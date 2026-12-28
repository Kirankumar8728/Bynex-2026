import express from "express";
import session from "express-session";
import 'express-session';
import nodemailer from "nodemailer";

declare module 'express-session' {
  interface SessionData {
    tokens: {
      access_token: string;
      expires_at: number;
    }
  }
}

import { createServer as createViteServer } from "vite";
import path from "path";
import crypto from "crypto";
import archiver from "archiver";

import { analyzeMarketData } from "./services/technicalAnalysis.js";
import { LocalDatabase, LocalSessionStore, normalizeWithdrawalStatus, WithdrawalStatus } from "./server/localDb.js";
import { UnifiedDatabase } from "./server/database.js";

const rootDir = process.cwd();

// ============================================================================
// Database (Hostinger MySQL with automatic Local Server fallback)
// ============================================================================
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(rootDir, "data");

const localDb = new LocalDatabase(dataDir);
const db = new UnifiedDatabase(localDb);
const sessionStore = new LocalSessionStore(dataDir, 24 * 60 * 60 * 1000);

// ============================================================================
// Security Helpers (Timing-safe compare, Scrypt hashing, CSV formula escaping)
// ============================================================================
const sha256Buffer = (val: string): Buffer => crypto.createHash('sha256').update(val, 'utf8').digest();

const safeStringEqual = (a: string, b: string): boolean => {
  return crypto.timingSafeEqual(sha256Buffer(a), sha256Buffer(b));
};

const hashPasswordScrypt = (password: string): string => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
};

const verifyPasswordScrypt = (password: string, stored: string): boolean => {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexDigest] = parts;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexDigest, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
};

const sanitizeCsvCell = (value: unknown): string => {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
};

const parseCsvLines = (csvText: string): Array<Record<string, string>> => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"' && csvText[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csvText[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      let val = (cols[idx] || '').trim();
      if (val.startsWith("'") && /^'[=+\-@\t\r]/.test(val)) {
        val = val.slice(1);
      }
      obj[header] = val;
    });
    return obj;
  });
};

const validateSafeNavigationUrl = (rawUrl?: string | null): string | null => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
};

// Server-side in-memory Admin Bearer Sessions (8h TTL)
const adminSessions = new Map<string, { username: string; expiresAt: number }>();

const getEnvAdminCredentials = () => {
  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = (process.env.ADMIN_PASSWORD || '').trim();
  return {
    configured: Boolean(username && password),
    username,
    password,
  };
};

const extractBearerToken = (req: express.Request): string | null => {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
};

const getAdminSession = (req: express.Request) => {
  const token = extractBearerToken(req);
  if (!token) return null;
  const sess = adminSessions.get(token);
  if (!sess) return null;
  if (sess.expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return null;
  }
  return { token, ...sess };
};

const requireAdminAuth = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const sess = getAdminSession(req);
  if (!sess) {
    return res.status(401).json({ success: false, error: 'Admin authentication required' });
  }
  (req as express.Request & { adminUser?: string }).adminUser = sess.username;
  next();
};

interface VerifiedDerivAccount {
  loginid: string;
  isVirtual: boolean;
  currency: string;
}

const derivTokenCache = new Map<string, { accounts: VerifiedDerivAccount[]; expiresAt: number }>();

const isVirtualDerivAccount = (loginid: string, accountType?: string, isVirtualFlag?: boolean): boolean => {
  const id = String(loginid || '').toUpperCase().trim();
  if (id.startsWith('DOT') || id.startsWith('VR')) return true;
  if (id.startsWith('ROT') || id.startsWith('CR') || id.startsWith('MF')) return false;
  if (accountType === 'demo') return true;
  if (accountType === 'real') return false;
  return Boolean(isVirtualFlag);
};

const extractDerivUserToken = (req: express.Request): string | null => {
  const bearer = extractBearerToken(req);
  if (bearer && !adminSessions.has(bearer)) {
    return bearer;
  }
  const sessionToken = req.session?.tokens?.access_token;
  const sessionExpires = req.session?.tokens?.expires_at || 0;
  if (sessionToken && sessionExpires > Date.now()) {
    return sessionToken;
  }
  return null;
};

const invalidateDerivTokenCache = (token?: string | null) => {
  if (!token) return;
  const key = crypto.createHash('sha256').update(token).digest('hex');
  derivTokenCache.delete(key);
};

const resolveAuthenticatedDerivAccounts = async (
  req: express.Request
): Promise<{ token: string; accounts: VerifiedDerivAccount[] } | null> => {
  const token = extractDerivUserToken(req);
  if (!token) return null;

  const cacheKey = crypto.createHash('sha256').update(token).digest('hex');
  const cached = derivTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { token, accounts: cached.accounts };
  }

  try {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (!token.includes('.')) {
      const appId = (process.env.VITE_DERIV_APP_ID || process.env.VITE_DERIV_CLIENT_ID || '33xFQTNLPkYu8CHmWGiE2').trim();
      if (appId) headers['Deriv-App-ID'] = appId;
    }
    const resp = await fetch('https://api.derivws.com/trading/v1/options/accounts', {
      method: 'GET',
      headers,
    });
    if (!resp.ok) {
      derivTokenCache.delete(cacheKey);
      return null;
    }
    const json = await resp.json() as { data?: Array<Record<string, unknown>> };
    const rows = Array.isArray(json?.data) ? json.data : [];
    const accounts: VerifiedDerivAccount[] = rows
      .map((row) => {
        const loginid = String(row.account_id || row.loginid || '').trim();
        const accountType = row.account_type ? String(row.account_type) : undefined;
        const isVirtualFlag = typeof row.is_virtual === 'boolean' ? row.is_virtual : undefined;
        return {
          loginid,
          isVirtual: isVirtualDerivAccount(loginid, accountType, isVirtualFlag),
          currency: String(row.currency || 'USD').trim().toUpperCase(),
        };
      })
      .filter((a) => Boolean(a.loginid));

    if (accounts.length === 0) return null;

    if (derivTokenCache.size > 500) {
      const firstKey = derivTokenCache.keys().next().value;
      if (firstKey) derivTokenCache.delete(firstKey);
    }
    derivTokenCache.set(cacheKey, { accounts, expiresAt: Date.now() + 5 * 60 * 1000 });
    return { token, accounts };
  } catch {
    return null;
  }
};

const getSmtpConfig = () => {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = process.env.SMTP_PASS || '';
  const port = Number(process.env.SMTP_PORT || '465') || 465;
  const secure = String(process.env.SMTP_SECURE || 'true').toLowerCase() !== 'false';
  const from = (process.env.SMTP_FROM || user || '').trim();
  return {
    configured: Boolean(host && user && pass),
    host,
    port,
    secure,
    user,
    pass,
    from,
  };
};

// ============================================================================
// Express Application & API Routes
// ============================================================================
async function startServer() {
  await db.init();

  const app = express();
  app.set('trust proxy', 1);
  const isProduction = process.env.NODE_ENV === 'production';
  const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  app.use(session({
    store: sessionStore,
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: isProduction,
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000
    }
  }));
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '5mb' }));

  // Request logging middleware
  app.use((req, _res, next) => {
    if (req.path.startsWith('/api')) {
      console.log(`[API] ${req.method} ${req.path}`);
    }
    next();
  });

  app.get("/api/health", (_req: express.Request, res: express.Response) => {
    res.json({
      status: "ok",
      uptimeSec: Math.floor(process.uptime())
    });
  });

  app.get("/api/pwa-manifest", (req: express.Request, res: express.Response) => {
    const rawRef =
      typeof req.query.startapp === 'string'
        ? req.query.startapp
        : typeof req.query.ref === 'string'
        ? req.query.ref
        : '';
    const cleanRef = rawRef.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    const startUrl = cleanRef ? `/?startapp=${encodeURIComponent(cleanRef)}` : '/';

    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({
      id: '/',
      name: 'Bynex Trader',
      short_name: 'Bynex',
      description: 'Independent options & chart trading terminal powered by Deriv API.',
      theme_color: '#07090e',
      background_color: '#07090e',
      display: 'standalone',
      start_url: startUrl,
      scope: '/',
      icons: [
        {
          src: '/pwa-192x192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa-maskable-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    });
  });

  // ============================================================================
  // Hidden /admintrader Authentication & Overview Routes
  // ============================================================================
  app.get("/api/admin/auth/status", async (req: express.Request, res: express.Response) => {
    try {
      const envCreds = getEnvAdminCredentials();
      const claimed = await db.getAdminCredential();
      const sess = getAdminSession(req);
      res.json({
        success: true,
        envConfigured: envCreds.configured,
        hasClaimedSetup: Boolean(claimed),
        authenticated: Boolean(sess),
        username: sess?.username || null,
      });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Status check failed' });
    }
  });

  app.post("/api/admin/auth/setup", async (req: express.Request, res: express.Response) => {
    try {
      const envCreds = getEnvAdminCredentials();
      if (envCreds.configured) {
        return res.status(403).json({
          success: false,
          error: 'Admin credentials are managed via environment variables (ADMIN_USERNAME / ADMIN_PASSWORD).',
        });
      }
      const existing = await db.getAdminCredential();
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'Admin account already claimed. Use standard login.',
        });
      }
      const { username, password } = req.body || {};
      if (typeof username !== 'string' || username.trim().length < 3 || typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({
          success: false,
          error: 'Username (min 3 chars) and password (min 8 chars) are required.',
        });
      }
      const cleanUser = username.trim();
      await db.setAdminCredential(cleanUser, hashPasswordScrypt(password));
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = Date.now() + 8 * 60 * 60 * 1000;
      adminSessions.set(token, { username: cleanUser, expiresAt });
      return res.json({ success: true, token, username: cleanUser, expiresAt });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Setup failed' });
    }
  });

  app.post("/api/admin/auth/login", async (req: express.Request, res: express.Response) => {
    try {
      const { username, password } = req.body || {};
      if (typeof username !== 'string' || !username.trim() || typeof password !== 'string' || !password) {
        return res.status(400).json({ success: false, error: 'Username and password are required' });
      }
      const cleanUser = username.trim();
      const envCreds = getEnvAdminCredentials();

      let valid = false;
      if (envCreds.configured) {
        const userMatch = safeStringEqual(cleanUser, envCreds.username);
        const passMatch = safeStringEqual(password, envCreds.password);
        valid = userMatch && passMatch;
      } else {
        const stored = await db.getAdminCredential();
        if (!stored) {
          return res.status(409).json({
            success: false,
            error: 'No admin credentials configured yet. Complete first-time setup or set ADMIN_USERNAME & ADMIN_PASSWORD in .env.',
          });
        }
        valid = safeStringEqual(cleanUser, stored.username) && verifyPasswordScrypt(password, stored.passwordHash);
      }

      if (!valid) {
        return res.status(401).json({ success: false, error: 'Invalid admin username or password' });
      }

      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = Date.now() + 8 * 60 * 60 * 1000;
      adminSessions.set(token, { username: cleanUser, expiresAt });

      return res.json({ success: true, token, username: cleanUser, expiresAt });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Login failed' });
    }
  });

  app.post("/api/admin/auth/logout", (req: express.Request, res: express.Response) => {
    const token = extractBearerToken(req);
    if (token) adminSessions.delete(token);
    res.json({ success: true });
  });

  app.get("/api/admin/system-status", requireAdminAuth, async (_req: express.Request, res: express.Response) => {
    const storage = db.getStorageInfo();
    const smtp = getSmtpConfig();
    res.json({
      success: true,
      storage,
      smtpConfigured: smtp.configured,
      smtpFrom: smtp.from || null,
    });
  });

  app.get("/api/download-source", requireAdminAuth, (_req: express.Request, res: express.Response) => {
    res.attachment("bynex-trader-source.zip");
    const archive = archiver("zip", { zlib: { level: 9 } });

    archive.on("error", (err) => {
      res.status(500).send({ error: err.message });
    });

    archive.pipe(res);
    archive.glob("**/*", {
      cwd: rootDir,
      ignore: ["node_modules/**", "dist/**", ".git/**", "firebase-debug.log", "data/**", ".env*"],
      dot: true
    });
    archive.finalize();
  });

  // ============================================================================
  // Deriv OAuth Callback/Token endpoint
  // ============================================================================
  app.post("/api/deriv/token", async (req: express.Request, res: express.Response) => {
    const { code, code_verifier, redirect_uri } = req.body || {};
    const OAUTH_CLIENT_ID = (
      process.env.VITE_DERIV_CLIENT_ID ||
      process.env.VITE_DERIV_APP_ID ||
      '33xFQTNLPkYu8CHmWGiE2'
    ).trim();

    if (
      typeof code !== 'string' || !code.trim() ||
      typeof code_verifier !== 'string' || !code_verifier.trim() ||
      typeof redirect_uri !== 'string' || !redirect_uri.trim()
    ) {
      return res.status(400).json({ error: "Missing required parameters (code, code_verifier, or redirect_uri) in request body" });
    }

    try {
      const parsedRedirect = new URL(redirect_uri.trim());
      if (parsedRedirect.protocol !== 'https:' && parsedRedirect.protocol !== 'http:') {
        return res.status(400).json({ error: "Invalid redirect_uri protocol" });
      }
    } catch {
      return res.status(400).json({ error: "Invalid redirect_uri format" });
    }

    try {
      const tokenRequestParams = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: OAUTH_CLIENT_ID,
        code: code.trim(),
        redirect_uri: redirect_uri.trim(),
        code_verifier: code_verifier.trim(),
      });

      const response = await fetch('https://auth.deriv.com/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenRequestParams.toString(),
      });

      const data = await response.json();

      if (!response.ok) {
        return res.status(response.status).json({
          error: data.error_description || data.error || 'Token exchange failed',
          details: data
        });
      }

      const expiresInSec = Number(data.expires_in);
      const validExpiresIn = Number.isFinite(expiresInSec) && expiresInSec > 0 ? expiresInSec : 3600;
      req.session.tokens = {
        access_token: data.access_token,
        expires_at: Date.now() + (validExpiresIn * 1000)
      };

      res.json({
        access_token: data.access_token,
        expires_in: validExpiresIn,
        token_type: data.token_type
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({
        error: "Internal server error during authentication exchange",
        message
      });
    }
  });

  app.get(["/callback", "/callback/"], (req: express.Request, res: express.Response) => {
    const queryString = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
    res.redirect("/" + queryString);
  });

  app.get("/api/deriv/session", (req: express.Request, res: express.Response) => {
    if (req.session?.tokens?.access_token && req.session.tokens.expires_at > Date.now()) {
      res.json({
        access_token: req.session.tokens.access_token,
        expires_at: req.session.tokens.expires_at
      });
    } else if (req.session?.tokens) {
      delete req.session.tokens;
      res.status(401).json({ error: "Session expired" });
    } else {
      res.status(401).json({ error: "No active secure session" });
    }
  });

  app.post("/api/deriv/logout", (req: express.Request, res: express.Response) => {
    invalidateDerivTokenCache(req.session?.tokens?.access_token || extractBearerToken(req));
    if (req.session) {
      req.session.destroy(() => {
        res.json({ success: true });
      });
    } else {
      res.json({ success: true });
    }
  });

  // ============================================================================
  // Withdrawals & Balances Routes
  // ============================================================================
  const ALLOWED_WITHDRAWAL_METHODS = new Set([
    'binance_pay',
    'crypto_usdt_bep20',
    'upi',
    'paypal',
    'bank_india',
    'airtm',
  ]);

  const validateAndFormatWithdrawalDetails = (
    method: string,
    rawFields: Record<string, unknown>,
    fallbackDetails: string
  ): { ok: true; details: string } | { ok: false; error: string } => {
    const clean = (v: unknown, maxLen = 120) =>
      typeof v === 'string' ? v.replace(/[\r\n<>]/g, ' ').trim().slice(0, maxLen) : '';
    const holderName = clean(rawFields.name, 80);

    switch (method) {
      case 'binance_pay': {
        const payId = clean(rawFields.binancePayId || fallbackDetails, 100);
        if (payId.length < 4) {
          return { ok: false, error: 'Enter a valid Binance Pay ID, UID, or Binance email.' };
        }
        return {
          ok: true,
          details: `Binance Pay ID: ${payId}${holderName ? ` | Name: ${holderName}` : ''}`,
        };
      }
      case 'crypto_usdt_bep20': {
        const addr = clean(rawFields.bep20Address || fallbackDetails, 80);
        if (!/^0x[a-fA-F0-9]{40}$/.test(addr)) {
          return { ok: false, error: 'Enter a valid USDT BEP20 (BSC) wallet address starting with 0x (42 characters).' };
        }
        return {
          ok: true,
          details: `USDT (BEP20): ${addr}`,
        };
      }
      case 'upi': {
        const upiId = clean(rawFields.upiId || fallbackDetails, 96);
        if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(upiId)) {
          return { ok: false, error: 'Enter a valid UPI ID (e.g. name@okaxis or 9876543210@ybl).' };
        }
        return {
          ok: true,
          details: `UPI ID: ${upiId}${holderName ? ` | Name: ${holderName}` : ''}`,
        };
      }
      case 'paypal': {
        const email = clean(rawFields.paypalEmail || fallbackDetails, 120);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return { ok: false, error: 'Enter a valid PayPal email address.' };
        }
        return {
          ok: true,
          details: `PayPal: ${email}${holderName ? ` | Name: ${holderName}` : ''}`,
        };
      }
      case 'bank_india': {
        const bankName = clean(rawFields.bankName, 80);
        const bankAcc = clean(rawFields.bankAcc, 32).replace(/\s+/g, '');
        const bankIfsc = clean(rawFields.bankIfsc, 16).toUpperCase();
        const acctName = clean(rawFields.bankHolder || holderName, 80);
        if (!acctName || acctName.length < 2) {
          return { ok: false, error: 'Enter the Bank Account Holder Name.' };
        }
        if (!/^[a-zA-Z0-9]{6,24}$/.test(bankAcc)) {
          return { ok: false, error: 'Enter a valid Indian Bank Account Number (6–24 characters).' };
        }
        if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bankIfsc)) {
          return { ok: false, error: 'Enter a valid 11-character Indian IFSC Code (e.g. HDFC0001234).' };
        }
        return {
          ok: true,
          details: `${bankName ? `${bankName} | ` : ''}A/C: ${bankAcc} | IFSC: ${bankIfsc} | Name: ${acctName}`,
        };
      }
      case 'airtm': {
        const airtmAccount = clean(rawFields.airtmAccount || fallbackDetails, 120);
        const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(airtmAccount);
        const isHandle = /^@?[a-zA-Z0-9._-]{3,40}$/.test(airtmAccount);
        if (!isEmail && !isHandle) {
          return { ok: false, error: 'Enter a valid Airtm registered email or @username.' };
        }
        return {
          ok: true,
          details: `Airtm: ${airtmAccount}${holderName ? ` | Name: ${holderName}` : ''}`,
        };
      }
      default:
        return { ok: false, error: 'Unsupported withdrawal method.' };
    }
  };

  const handleCreateWithdrawal = async (req: express.Request, res: express.Response) => {
    const authUser = await resolveAuthenticatedDerivAccounts(req);
    if (!authUser) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required. Please sign in with your Deriv account to withdraw.',
      });
    }

    const { userId, amount, currency, method, details, methodFields } = req.body || {};
    const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
    if (!cleanUserId) {
      return res.status(400).json({ success: false, error: "User ID is required" });
    }

    const verifiedAccount = authUser.accounts.find((a) => a.loginid === cleanUserId);
    if (!verifiedAccount) {
      return res.status(403).json({
        success: false,
        error: "Unauthorized account. Withdrawals are only permitted for your own verified Deriv account.",
      });
    }
    if (verifiedAccount.isVirtual) {
      return res.status(403).json({
        success: false,
        error: "A verified Real Deriv account is required to withdraw referral earnings.",
      });
    }

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 10) {
      return res.status(400).json({
        success: false,
        error: "Minimum withdrawal amount is $10.00 USD.",
      });
    }

    const cleanMethod = typeof method === 'string' ? method.trim().toLowerCase() : '';
    if (!ALLOWED_WITHDRAWAL_METHODS.has(cleanMethod)) {
      return res.status(400).json({
        success: false,
        error: "Please select an approved withdrawal method (Binance Pay, Crypto USDT BEP20, UPI, Bank Transfer India, PayPal, or Airtm).",
      });
    }

    const rawFields =
      methodFields && typeof methodFields === 'object' && !Array.isArray(methodFields)
        ? (methodFields as Record<string, unknown>)
        : {};
    const formatted = validateAndFormatWithdrawalDetails(
      cleanMethod,
      rawFields,
      typeof details === 'string' ? details : ''
    );
    if (!formatted.ok) {
      return res.status(400).json({ success: false, error: formatted.error });
    }

    try {
      const record = await db.createWithdrawal({
        userId: verifiedAccount.loginid,
        amount: Number(parsedAmount.toFixed(2)),
        currency: typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase().slice(0, 16) : 'USD',
        method: cleanMethod,
        details: formatted.details,
        walletNickname: null,
      });
      res.json({ success: true, id: record.id, withdrawal: record });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Failed to save withdrawal";
      const statusCode =
        msg === 'Insufficient balance' || msg.includes('Minimum referral withdrawal') ? 400 : 500;
      res.status(statusCode).json({ success: false, error: msg });
    }
  };

  app.post("/api/w-requests", handleCreateWithdrawal);
  app.post("/api/withdrawals", handleCreateWithdrawal);

  // Authenticated user-scoped real withdrawal list (admin session returns all)
  const handleGetWithdrawals = async (req: express.Request, res: express.Response) => {
    try {
      const adminSess = getAdminSession(req);
      const data = await db.getWithdrawals(300);
      if (adminSess) {
        return res.json(data);
      }
      const authUser = await resolveAuthenticatedDerivAccounts(req);
      if (!authUser) {
        return res.status(401).json({ success: false, error: "Authentication required to view withdrawals" });
      }
      const verifiedRealIds = new Set(
        authUser.accounts.filter((a) => !a.isVirtual).map((a) => a.loginid)
      );
      if (verifiedRealIds.size === 0) {
        return res.json([]);
      }
      return res.json(data.filter((w) => verifiedRealIds.has(w.userId)));
    } catch (error: unknown) {
      console.error("[API] Failed to fetch withdrawals:", error);
      res.status(500).json({ error: "Failed to read withdrawal database" });
    }
  };

  app.get("/api/w-requests", handleGetWithdrawals);
  app.get("/api/withdrawals", handleGetWithdrawals);

  app.get("/api/admin/withdrawals", requireAdminAuth, async (_req: express.Request, res: express.Response) => {
    try {
      const data = await db.getWithdrawals(300);
      res.json({ success: true, withdrawals: data, paymentAgentConfigured: Boolean((process.env.DERIV_PAYMENT_AGENT_TOKEN || '').trim()) });
    } catch (error: unknown) {
      res.status(500).json({ success: false, error: error instanceof Error ? error.message : 'Failed to load withdrawals' });
    }
  });

  const ALLOWED_WITHDRAWAL_INPUT_STATUSES = new Set([
    'pending',
    'payment_on_hold',
    'payment_sent',
    'payment_successful',
    'payment_canceled',
    'paid',
    'rejected',
  ]);

  const handleUpdateWithdrawal = async (req: express.Request, res: express.Response) => {
    const id = String(req.params.id || '').trim();
    const { status, rejectionReason, statusNote, transactionId } = req.body || {};
    const rawStatus = typeof status === 'string' ? status.trim().toLowerCase() : '';
    if (!id || !ALLOWED_WITHDRAWAL_INPUT_STATUSES.has(rawStatus)) {
      return res.status(400).json({
        success: false,
        error: "Valid withdrawal ID and status ('pending', 'payment_on_hold', 'payment_sent', 'payment_successful', or 'payment_canceled') required",
      });
    }

    const noteText =
      typeof statusNote === 'string'
        ? statusNote
        : typeof rejectionReason === 'string'
        ? rejectionReason
        : undefined;
    const txRef = typeof transactionId === 'string' ? transactionId : undefined;

    try {
      const updated = await db.updateWithdrawalStatus(
        id,
        rawStatus as WithdrawalStatus | 'paid' | 'rejected',
        noteText,
        txRef
      );
      res.json({ success: true, withdrawal: updated });
    } catch (error: unknown) {
      const statusCode = typeof (error as { statusCode?: number })?.statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
      res.status(statusCode).json({ success: false, error: error instanceof Error ? error.message : "Failed to update withdrawal" });
    }
  };

  app.patch("/api/w-requests/:id", requireAdminAuth, handleUpdateWithdrawal);
  app.patch("/api/withdrawals/:id", requireAdminAuth, handleUpdateWithdrawal);
  app.patch("/api/admin/withdrawals/:id", requireAdminAuth, handleUpdateWithdrawal);

  const buildDerivRestHeaders = (token: string): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
    // Personal Access Tokens (without JWT segments) require Deriv-App-ID header
    if (!token.includes('.')) {
      const appId = (
        process.env.VITE_DERIV_APP_ID ||
        process.env.VITE_DERIV_CLIENT_ID ||
        '111810'
      ).trim();
      if (appId) {
        headers['Deriv-App-ID'] = appId;
      }
    }
    return headers;
  };

  app.post("/api/admin/withdrawals/:id/send-wallet", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ success: false, error: 'Withdrawal ID is required' });
    }

    try {
      const record = await db.getWithdrawalById(id);
      if (!record) {
        return res.status(404).json({ success: false, error: 'Withdrawal request not found' });
      }
      const currentStatus = normalizeWithdrawalStatus(record.status);
      if (currentStatus === 'payment_successful' || currentStatus === 'payment_canceled') {
        return res.status(409).json({ success: false, error: `Withdrawal is already finalized (${currentStatus}).` });
      }

      const { toNickname, currency, dryRun, agentToken, statusNote } = req.body || {};
      const resolvedToken =
        (typeof agentToken === 'string' && agentToken.trim()) ||
        (process.env.DERIV_PAYMENT_AGENT_TOKEN || '').trim();

      if (!resolvedToken) {
        return res.status(400).json({
          success: false,
          error: 'Deriv Payment Agent token is required. Configure DERIV_PAYMENT_AGENT_TOKEN in .env or enter an authorized agent token with payment scope.',
        });
      }

      const targetNickname = (
        (typeof toNickname === 'string' && toNickname.trim()) ||
        record.walletNickname ||
        ''
      ).trim();

      if (!targetNickname || targetNickname.length > 128) {
        return res.status(400).json({
          success: false,
          error: 'Valid target Deriv Wallet Nickname / Account ID is required.',
        });
      }

      const resolvedCurrency = (
        (typeof currency === 'string' && currency.trim()) ||
        record.currency ||
        'USD'
      ).trim().toUpperCase().slice(0, 16);

      const isDryRun = Boolean(dryRun);
      const derivRes = await fetch('https://api.derivws.com/payment-agents/v1/transfer', {
        method: 'POST',
        headers: buildDerivRestHeaders(resolvedToken),
        body: JSON.stringify({
          to_nickname: targetNickname,
          amount: Number(record.amount),
          currency: resolvedCurrency,
          dry_run: isDryRun,
        }),
      });

      const derivData = await derivRes.json().catch(() => ({})) as {
        data?: { status?: string; transaction_id?: string | number; request_id?: string };
        status?: string;
        transaction_id?: string | number;
        request_id?: string;
        errors?: Array<{ message?: string; code?: string }>;
        error?: { message?: string };
        message?: string;
      };

      if (!derivRes.ok) {
        const msg =
          derivData?.errors?.[0]?.message ||
          derivData?.error?.message ||
          derivData?.message ||
          `Deriv Wallet transfer API returned HTTP ${derivRes.status}`;
        return res.status(derivRes.status >= 400 && derivRes.status < 600 ? derivRes.status : 502).json({
          success: false,
          error: msg,
        });
      }

      const transferPayload = derivData?.data || derivData;
      const transferStatus = String(transferPayload?.status || (isDryRun ? 'dry_run_ok' : 'complete')).toLowerCase();
      const txOrReqId = transferPayload?.transaction_id
        ? String(transferPayload.transaction_id)
        : transferPayload?.request_id
        ? String(transferPayload.request_id)
        : undefined;

      if (isDryRun) {
        return res.json({
          success: true,
          dryRun: true,
          transferStatus,
          toNickname: targetNickname,
          amount: record.amount,
          currency: resolvedCurrency,
          withdrawal: record,
          message: `Dry run verified for ${targetNickname} (${record.amount} ${resolvedCurrency}). Ready to send.`,
        });
      }

      const nextStatus: WithdrawalStatus =
        transferStatus === 'pending' ? 'payment_sent' : 'payment_successful';
      const defaultNote =
        nextStatus === 'payment_successful'
          ? `Sent directly to Deriv Wallet (${targetNickname})`
          : `Queued to Deriv Wallet (${targetNickname})`;

      const updated = await db.updateWithdrawalStatus(
        id,
        nextStatus,
        typeof statusNote === 'string' && statusNote.trim() ? statusNote.trim() : defaultNote,
        txOrReqId
      );

      return res.json({
        success: true,
        dryRun: false,
        transferStatus,
        toNickname: targetNickname,
        requestId: transferPayload?.request_id || null,
        transactionId: txOrReqId || null,
        withdrawal: updated,
        message:
          nextStatus === 'payment_successful'
            ? `Payment successfully sent to Deriv Wallet ${targetNickname}.`
            : `Payment transfer queued to Deriv Wallet ${targetNickname}.`,
      });
    } catch (error: unknown) {
      const statusCode = typeof (error as { statusCode?: number })?.statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
      return res.status(statusCode).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to execute Deriv wallet payout',
      });
    }
  });

  app.post("/api/admin/withdrawals/:id/check-wallet-transfer", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ success: false, error: 'Withdrawal ID is required' });
    }

    try {
      const record = await db.getWithdrawalById(id);
      if (!record) {
        return res.status(404).json({ success: false, error: 'Withdrawal request not found' });
      }
      const { agentToken, requestId } = req.body || {};
      const resolvedToken =
        (typeof agentToken === 'string' && agentToken.trim()) ||
        (process.env.DERIV_PAYMENT_AGENT_TOKEN || '').trim();
      const targetRequestId = ((typeof requestId === 'string' && requestId.trim()) || record.transactionId || '').trim();

      if (!resolvedToken || !targetRequestId) {
        return res.status(400).json({
          success: false,
          error: 'Both Payment Agent token and transfer request/transaction ID are required to check status.',
        });
      }

      const derivRes = await fetch(
        `https://api.derivws.com/payment-agents/v1/transfer/${encodeURIComponent(targetRequestId)}`,
        {
          method: 'GET',
          headers: buildDerivRestHeaders(resolvedToken),
        }
      );

      const derivData = await derivRes.json().catch(() => ({})) as {
        data?: { status?: string; transaction_id?: string | number };
        status?: string;
        transaction_id?: string | number;
        errors?: Array<{ message?: string }>;
        error?: { message?: string };
        message?: string;
      };

      if (!derivRes.ok) {
        const msg =
          derivData?.errors?.[0]?.message ||
          derivData?.error?.message ||
          derivData?.message ||
          `Transfer status check returned HTTP ${derivRes.status}`;
        return res.status(derivRes.status >= 400 && derivRes.status < 600 ? derivRes.status : 502).json({
          success: false,
          error: msg,
        });
      }

      const payload = derivData?.data || derivData;
      const remoteStatus = String(payload?.status || '').toLowerCase();
      let updated = record;
      if (remoteStatus === 'complete' && normalizeWithdrawalStatus(record.status) !== 'payment_successful') {
        const finalTx = payload?.transaction_id ? String(payload.transaction_id) : targetRequestId;
        updated = await db.updateWithdrawalStatus(
          id,
          'payment_successful',
          record.statusNote || 'Confirmed complete by Deriv Payment Agent API',
          finalTx
        );
      }

      return res.json({
        success: true,
        transferStatus: remoteStatus || 'unknown',
        withdrawal: updated,
      });
    } catch (error: unknown) {
      return res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Failed to check Deriv wallet transfer status',
      });
    }
  });

  // ============================================================================
  // Referral Traffic, Clicks, Signups, History, Export & Import Routes
  // ============================================================================
  app.post("/api/referrals/track", async (req: express.Request, res: express.Response) => {
    const { eventType, referrerId, referredUserId, relatedAccountIds, source, landingPath } = req.body || {};
    if (typeof referrerId !== 'string' || !referrerId.trim()) {
      return res.status(400).json({ success: false, error: "referrerId is required" });
    }
    const cleanReferrerId = referrerId.trim().slice(0, 128);
    const cleanReferredId = typeof referredUserId === 'string' && referredUserId.trim()
      ? referredUserId.trim().slice(0, 128)
      : null;
    const cleanRelatedIds = Array.isArray(relatedAccountIds)
      ? Array.from(
          new Set(
            relatedAccountIds
              .filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
              .map((id) => id.trim().slice(0, 128))
          )
        ).slice(0, 20)
      : [];

    const cleanType = eventType === 'signup' ? 'signup' : eventType === 'visit' ? 'visit' : 'click';
    if (cleanType === 'signup') {
      const ownUpper = new Set<string>([
        ...(cleanReferredId ? [cleanReferredId.toUpperCase()] : []),
        ...cleanRelatedIds.map((id) => id.toUpperCase()),
      ]);
      if (ownUpper.has(cleanReferrerId.toUpperCase())) {
        return res.status(400).json({ success: false, error: "Self-referrals are not permitted" });
      }
    }

    const ua = String(req.headers['user-agent'] || '');
    const uaHash = ua ? crypto.createHash('sha256').update(ua).digest('hex').slice(0, 16) : '';

    try {
      const record = await db.trackReferralEvent({
        eventType: cleanType,
        referrerId: cleanReferrerId,
        referredUserId: cleanReferredId,
        relatedAccountIds: cleanRelatedIds,
        source: typeof source === 'string' && source.trim() ? source.trim().slice(0, 64) : 'direct',
        landingPath: typeof landingPath === 'string' && landingPath.trim() ? landingPath.trim().slice(0, 255) : '/',
        userAgentHash: uaHash,
      });
      res.json({ success: true, event: record });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to track referral event' });
    }
  });

  app.post("/api/referrals/sync-accounts", async (req: express.Request, res: express.Response) => {
    const authUser = await resolveAuthenticatedDerivAccounts(req);
    if (!authUser || authUser.accounts.length === 0) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    try {
      const accountIds = authUser.accounts.map((a) => a.loginid).filter(Boolean);
      const result = await db.syncReferralAccountAliases(accountIds);
      res.json({ success: true, referrerId: result.referrerId });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to sync referral accounts' });
    }
  });

  app.get("/api/referral-balance/:userId", async (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId || '').trim();
    if (!userId) {
      return res.json({ balance: 0, totalReferrals: 0 });
    }
    const adminSess = getAdminSession(req);
    if (!adminSess) {
      const authUser = await resolveAuthenticatedDerivAccounts(req);
      if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      if (!authUser.accounts.some((a) => a.loginid === userId)) {
        return res.status(403).json({ success: false, error: 'Forbidden account lookup' });
      }
    }
    try {
      const rec = await db.getBalance(userId);
      res.json({
        balance: rec.balance,
        totalReferrals: rec.referralsCount,
        updatedAt: rec.updatedAt || null,
      });
    } catch {
      res.json({ balance: 0, totalReferrals: 0 });
    }
  });

  app.get("/api/referrals/user/:userId", async (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId || '').trim();
    if (!userId) {
      return res.status(400).json({ success: false, error: 'userId is required' });
    }
    const adminSess = getAdminSession(req);
    if (!adminSess) {
      const authUser = await resolveAuthenticatedDerivAccounts(req);
      if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
      }
      if (!authUser.accounts.some((a) => a.loginid === userId)) {
        return res.status(403).json({ success: false, error: 'Forbidden account lookup' });
      }
    }
    try {
      const dashboard = await db.getUserReferralDashboard(userId);
      res.json({ success: true, ...dashboard });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to fetch referral stats' });
    }
  });

  const buildCsvFromExport = (data: Awaited<ReturnType<typeof db.exportReferralData>>) => {
    const header = [
      'record_type',
      'id',
      'referrer_id',
      'referred_user_id',
      'user_id',
      'contract_id',
      'event_type',
      'source',
      'buy_price',
      'profit',
      'commission',
      'balance',
      'referrals_count',
      'timestamp',
      'currency',
      'method',
      'details',
      'wallet_nickname',
      'status',
      'status_note',
      'transaction_id',
      'amount',
    ];
    const lines = [header.join(',')];

    for (const b of data.balances) {
      lines.push([
        'balance', '', b.userId, '', b.userId, '', 'balance_snapshot', '', '', '', '',
        b.balance, b.referralsCount, b.updatedAt, '', '', '', '', '', '', '', ''
      ].map(sanitizeCsvCell).join(','));
    }
    for (const r of data.referrals) {
      lines.push([
        'referral', `${r.referrerId}:${r.referredUserId}`, r.referrerId, r.referredUserId, r.referredUserId, '', 'referral_link', '', '', '', '', '', '', r.firstTradedAt,
        '', '', '', '', '', '', '', ''
      ].map(sanitizeCsvCell).join(','));
    }
    for (const ev of data.events) {
      lines.push([
        'event', ev.id, ev.referrerId, ev.referredUserId || '', ev.referredUserId || '', '', ev.eventType, ev.source, '', '', '', '', '', ev.timestamp,
        '', '', ev.landingPath || '/', '', '', '', '', ''
      ].map(sanitizeCsvCell).join(','));
    }
    for (const t of data.trades) {
      lines.push([
        'trade', t.contractId, t.referrerId || '', t.userId, t.userId, t.contractId, 'commission', 'trade', t.buyPrice, t.profit, t.commission, '', '', t.timestamp,
        '', '', '', '', '', '', '', ''
      ].map(sanitizeCsvCell).join(','));
    }
    for (const w of data.withdrawals) {
      lines.push([
        'withdrawal',
        w.id,
        '',
        '',
        w.userId,
        '',
        'payout',
        'withdrawal',
        '',
        '',
        '',
        '',
        '',
        new Date(w.timestamp).toISOString(),
        w.currency || 'USD',
        w.method,
        w.details,
        w.walletNickname || '',
        w.status,
        w.statusNote || w.rejectionReason || '',
        w.transactionId || '',
        w.amount,
      ].map(sanitizeCsvCell).join(','));
    }

    return lines.join('\n');
  };

  const parseImportBody = (body: Record<string, unknown>) => {
    const format = String(body.format || 'json').toLowerCase();
    if (format === 'csv' && typeof body.csv === 'string') {
      const rows = parseCsvLines(body.csv);
      const balances: Array<{ userId: string; balance: number; referralsCount: number; updatedAt?: string }> = [];
      const referrals: Array<{ referrerId: string; referredUserId: string; firstTradedAt: string }> = [];
      const trades: Array<{ userId: string; contractId: string; buyPrice: number; profit: number; commission: number; referrerId: string | null; awardedTo: string; timestamp: string }> = [];
      const events: Array<{ id: string; eventType: 'click' | 'visit' | 'signup'; referrerId: string; referredUserId: string | null; source: string; landingPath: string; userAgentHash: string; timestamp: string }> = [];
      const withdrawals: Array<{
        id: string;
        userId: string;
        amount: number;
        currency?: string;
        method: string;
        details: string;
        walletNickname?: string | null;
        status: WithdrawalStatus;
        timestamp: number;
        statusNote?: string | null;
        transactionId?: string | null;
        rejectionReason?: string | null;
      }> = [];

      for (const row of rows) {
        const kind = (row.record_type || '').toLowerCase();
        if (kind === 'balance' && row.user_id) {
          balances.push({
            userId: row.user_id,
            balance: Number(row.balance || 0),
            referralsCount: Number(row.referrals_count || 0),
            updatedAt: row.timestamp || new Date().toISOString(),
          });
        } else if (kind === 'referral' && row.referrer_id && row.referred_user_id) {
          referrals.push({
            referrerId: row.referrer_id,
            referredUserId: row.referred_user_id,
            firstTradedAt: row.timestamp || new Date().toISOString(),
          });
        } else if (kind === 'trade' && row.user_id && row.contract_id) {
          trades.push({
            userId: row.user_id,
            contractId: row.contract_id,
            buyPrice: Number(row.buy_price || 0),
            profit: Number(row.profit || 0),
            commission: Number(row.commission || 0),
            referrerId: row.referrer_id || null,
            awardedTo: row.referrer_id || row.user_id,
            timestamp: row.timestamp || new Date().toISOString(),
          });
        } else if (kind === 'event' && row.referrer_id) {
          const evType = row.event_type === 'signup' ? 'signup' : row.event_type === 'visit' ? 'visit' : 'click';
          events.push({
            id: row.id || `evt_${crypto.randomBytes(8).toString('hex')}`,
            eventType: evType,
            referrerId: row.referrer_id,
            referredUserId: row.referred_user_id || null,
            source: row.source || 'import',
            landingPath: row.details || '/',
            userAgentHash: '',
            timestamp: row.timestamp || new Date().toISOString(),
          });
        } else if (kind === 'withdrawal' && row.user_id) {
          const parsedAmt = Number(row.amount || row.balance || 0);
          const parsedTs = Date.parse(row.timestamp || '') || Number(row.timestamp) || Date.now();
          if (Number.isFinite(parsedAmt) && parsedAmt > 0) {
            const normStatus = normalizeWithdrawalStatus(row.status);
            withdrawals.push({
              id: row.id || `wd_${crypto.randomBytes(8).toString('hex')}`,
              userId: row.user_id,
              amount: parsedAmt,
              currency: row.currency || 'USD',
              method: row.method || 'deriv_wallet',
              details: row.details || '',
              walletNickname: row.wallet_nickname || null,
              status: normStatus,
              timestamp: parsedTs,
              statusNote: row.status_note || null,
              transactionId: row.transaction_id || null,
              rejectionReason: normStatus === 'payment_canceled' ? (row.status_note || null) : null,
            });
          }
        }
      }
      return { balances, referrals, trades, events, withdrawals };
    }

    const dataObj = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>;
    return {
      balances: Array.isArray(dataObj.balances) ? dataObj.balances : [],
      referrals: Array.isArray(dataObj.referrals) ? dataObj.referrals : [],
      trades: Array.isArray(dataObj.trades) ? dataObj.trades : [],
      events: Array.isArray(dataObj.events) ? dataObj.events : [],
      withdrawals: Array.isArray(dataObj.withdrawals) ? dataObj.withdrawals : [],
    };
  };

  app.get("/api/referrals/user/:userId/export", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId || '').trim();
    const format = String(req.query.format || 'json').toLowerCase();
    if (!userId) return res.status(400).json({ error: 'userId is required' });
    try {
      const data = await db.exportReferralData(userId);
      if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="refer-earn-${userId.replace(/[^a-zA-Z0-9_-]/g, '')}.csv"`);
        return res.send(buildCsvFromExport(data));
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="refer-earn-${userId.replace(/[^a-zA-Z0-9_-]/g, '')}.json"`);
      return res.send(JSON.stringify({ exportedAt: new Date().toISOString(), userId, ...data }, null, 2));
    } catch (err: unknown) {
      return res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed' });
    }
  });

  app.post("/api/referrals/user/:userId/import", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId || '').trim();
    if (!userId) return res.status(400).json({ success: false, error: 'userId is required' });
    try {
      const parsed = parseImportBody((req.body || {}) as Record<string, unknown>);
      const result = await db.importReferralData(parsed, {
        allowBalanceMutation: false,
        scopeUserId: userId,
      });
      res.json({ success: true, imported: result });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : 'Import failed' });
    }
  });

  app.get("/api/admin/referrals", requireAdminAuth, async (_req: express.Request, res: express.Response) => {
    try {
      const summary = await db.getSummary();
      res.json({ success: true, ...summary, storage: db.getStorageInfo() });
    } catch (error: unknown) {
      res.status(500).json({ success: false, error: error instanceof Error ? error.message : "Failed to load referral summary" });
    }
  });

  app.get("/api/admin/referrals/export", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const format = String(req.query.format || 'json').toLowerCase();
    try {
      const data = await db.exportReferralData();
      if (format === 'csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="bynex-refer-earn-full.csv"');
        return res.send(buildCsvFromExport(data));
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="bynex-refer-earn-full.json"');
      return res.send(JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2));
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Export failed' });
    }
  });

  app.post("/api/admin/referrals/import", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    try {
      const parsed = parseImportBody((req.body || {}) as Record<string, unknown>);
      const result = await db.importReferralData(parsed, { allowBalanceMutation: true });
      res.json({ success: true, imported: result });
    } catch (err: unknown) {
      res.status(400).json({ success: false, error: err instanceof Error ? err.message : 'Import failed' });
    }
  });

  app.post("/api/process-trade", async (req: express.Request, res: express.Response) => {
    const { userId, contractId, profit, buyPrice, appId, referrerId, relatedAccountIds } = req.body || {};
    if (typeof userId !== 'string' || !userId.trim() || !contractId) {
      return res.status(400).json({ error: "Missing data" });
    }
    const cleanUserId = userId.trim();
    const cleanReferrerId = (typeof referrerId === 'string' && referrerId.trim()) ? referrerId.trim() : null;

    const upperId = cleanUserId.toUpperCase();
    if (upperId.startsWith('VRTC') || upperId.startsWith('VR') || upperId.startsWith('DOT')) {
      return res.json({ success: false, reason: "Demo trades are excluded from commission" });
    }

    const envAppId = (process.env.VITE_DERIV_APP_ID || '').trim();
    const envClientId = (process.env.VITE_DERIV_CLIENT_ID || '').trim();
    const appStr = appId !== undefined && appId !== null ? String(appId).trim() : '';
    const ALLOWED_APP_IDS = [envAppId, envClientId, '33xFQTNLPkYu8CHmWGiE2', '32FjINZV8sXfdKQcVvnZf', '111810'].filter(Boolean);
    if (!appStr || !ALLOWED_APP_IDS.includes(appStr)) {
      return res.json({ success: false, reason: "External trade ignored" });
    }

    try {
      const authUser = await resolveAuthenticatedDerivAccounts(req).catch(() => null);
      const bodyRelated = Array.isArray(relatedAccountIds)
        ? relatedAccountIds.filter((id): id is string => typeof id === 'string' && Boolean(id.trim())).map((id) => id.trim())
        : [];
      const verifiedRelated = authUser ? authUser.accounts.map((a) => a.loginid) : [];
      const mergedRelated = Array.from(new Set([...verifiedRelated, ...bodyRelated])).slice(0, 20);

      const cleanContractId = String(contractId).trim();
      const result = await db.processTradeCommission({
        userId: cleanUserId,
        contractId: cleanContractId,
        buyPrice: Number(buyPrice || 0),
        profit: Number(profit || 0),
        referrerId: cleanReferrerId,
        relatedAccountIds: mergedRelated,
      });

      res.json({ success: true, commission: result.commission, awardedTo: result.awardedTo });
    } catch (error: unknown) {
      const statusCode = typeof (error as { statusCode?: number })?.statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : 500;
      res.status(statusCode).json({ success: false, error: error instanceof Error ? error.message : "Failed to record trade" });
    }
  });

  // ============================================================================
  // Email Subscribers & Admin Email Broadcasts
  // ============================================================================
  app.post("/api/subscribers", async (req: express.Request, res: express.Response) => {
    const { email, name, userId, consentMarketing, source } = req.body || {};
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({ success: false, error: 'Please enter a valid email address.' });
    }
    if (consentMarketing !== true) {
      return res.status(400).json({ success: false, error: 'Explicit opt-in consent is required.' });
    }
    try {
      const sub = await db.upsertSubscriber({
        email: email.trim(),
        name: typeof name === 'string' ? name.trim().slice(0, 128) : null,
        userId: typeof userId === 'string' ? userId.trim().slice(0, 128) : null,
        consentMarketing: true,
        source: typeof source === 'string' ? source.trim().slice(0, 64) : 'popup',
      });
      res.json({ success: true, subscriber: sub });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Subscription failed' });
    }
  });

  app.get("/api/admin/subscribers", requireAdminAuth, async (_req: express.Request, res: express.Response) => {
    try {
      const subscribers = await db.getSubscribers(1000);
      const broadcasts = await db.getEmailBroadcasts(30);
      res.json({
        success: true,
        subscribers,
        broadcasts,
        smtpConfigured: getSmtpConfig().configured,
      });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to load subscribers' });
    }
  });

  app.delete("/api/admin/subscribers/:id", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ success: false, error: 'Subscriber ID required' });
    try {
      const deleted = await db.deleteSubscriber(id);
      res.json({ success: true, deleted });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  app.post("/api/admin/emails/send", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const { subject, body, testEmail } = req.body || {};
    if (typeof subject !== 'string' || !subject.trim() || typeof body !== 'string' || !body.trim()) {
      return res.status(400).json({ success: false, error: 'Subject and email message body are required.' });
    }

    const adminUser = (req as express.Request & { adminUser?: string }).adminUser || 'admin';
    const subscribers = await db.getSubscribers(1000);
    const optedIn = subscribers.filter((s) => s.consentMarketing).map((s) => s.email);
    const recipients = typeof testEmail === 'string' && testEmail.trim()
      ? [testEmail.trim()]
      : optedIn;

    if (recipients.length === 0) {
      return res.status(400).json({ success: false, error: 'No opted-in email subscribers found.' });
    }

    const smtp = getSmtpConfig();
    if (!smtp.configured) {
      const rec = await db.recordEmailBroadcast({
        subject: subject.trim(),
        body: body.trim(),
        recipientCount: recipients.length,
        sentCount: 0,
        status: 'logged_no_smtp',
        errorSummary: 'SMTP environment variables (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured on the server.',
        sentBy: adminUser,
      });
      return res.json({
        success: true,
        sentCount: 0,
        recipientCount: recipients.length,
        smtpConfigured: false,
        broadcast: rec,
        message: 'Campaign saved to history. Configure SMTP_HOST, SMTP_USER, and SMTP_PASS in .env to deliver live emails, or export subscriber emails.',
      });
    }

    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth: { user: smtp.user, pass: smtp.pass },
      });

      let sentCount = 0;
      const errors: string[] = [];
      for (const recipient of recipients) {
        try {
          await transporter.sendMail({
            from: smtp.from,
            to: recipient,
            subject: subject.trim(),
            text: `${body.trim()}\n\n---\nBynex Trader (Independent Deriv API Interface). You received this message because you opted in to updates.`,
          });
          sentCount++;
        } catch (err: unknown) {
          errors.push(`${recipient}: ${err instanceof Error ? err.message : 'send error'}`);
        }
      }

      const rec = await db.recordEmailBroadcast({
        subject: subject.trim(),
        body: body.trim(),
        recipientCount: recipients.length,
        sentCount,
        status: errors.length === 0 ? 'sent' : 'partial_error',
        errorSummary: errors.length > 0 ? errors.slice(0, 5).join('; ') : null,
        sentBy: adminUser,
      });

      return res.json({
        success: true,
        sentCount,
        recipientCount: recipients.length,
        smtpConfigured: true,
        broadcast: rec,
        message: `Delivered to ${sentCount} of ${recipients.length} recipient(s).`,
      });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'SMTP delivery failed' });
    }
  });

  // ============================================================================
  // Push Notifications (Public Feed, Subscribers & Admin Broadcast)
  // ============================================================================
  app.get("/api/notifications", async (req: express.Request, res: express.Response) => {
    try {
      const includeAll = String(req.query.includeAll || '') === '1';
      const isReal = String(req.query.isReal || '') === '1';
      const isSubscriber = String(req.query.isSubscriber || '') === '1';
      const list = await db.getNotifications(40);
      const filtered = includeAll
        ? list
        : list.filter((n) => {
            const seg = (n.targetSegment || 'all').toLowerCase();
            if (seg === 'real_traders') return isReal;
            if (seg === 'subscribers') return isSubscriber;
            return true;
          });
      res.json({ success: true, notifications: filtered.slice(0, 25) });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to load notifications' });
    }
  });

  app.post("/api/notifications/subscribe", async (req: express.Request, res: express.Response) => {
    const { clientToken, userId, isRealTrader, browserPermission } = req.body || {};
    if (typeof clientToken !== 'string' || clientToken.trim().length < 8) {
      return res.status(400).json({ success: false, error: 'Valid clientToken is required.' });
    }
    try {
      const subscriber = await db.upsertPushSubscriber({
        clientToken: clientToken.trim().slice(0, 120),
        userId: typeof userId === 'string' && userId.trim() ? userId.trim().slice(0, 120) : null,
        isRealTrader: Boolean(isRealTrader),
        browserPermission: typeof browserPermission === 'string' ? browserPermission.trim().slice(0, 32) : 'default',
      });
      res.json({ success: true, subscriber });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to save push subscription' });
    }
  });

  app.post("/api/notifications/unsubscribe", async (req: express.Request, res: express.Response) => {
    const { clientToken } = req.body || {};
    if (typeof clientToken !== 'string' || !clientToken.trim()) {
      return res.status(400).json({ success: false, error: 'clientToken is required.' });
    }
    try {
      const removed = await db.removePushSubscriber(clientToken.trim());
      res.json({ success: true, removed });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to unsubscribe' });
    }
  });

  app.get("/api/admin/push-subscribers", requireAdminAuth, async (_req: express.Request, res: express.Response) => {
    try {
      const [pushSubs, emailSubs] = await Promise.all([
        db.getPushSubscribers(500),
        db.getSubscribers(1000),
      ]);
      const emailOptedInCount = emailSubs.filter((s) => s.consentMarketing).length;
      const realTraderPushCount = pushSubs.filter((s) => s.isRealTrader).length;
      res.json({
        success: true,
        pushSubscribers: pushSubs,
        counts: {
          pushSubscribers: pushSubs.length,
          emailSubscribers: emailOptedInCount,
          realTraderPush: realTraderPushCount,
        },
      });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to load push subscribers' });
    }
  });

  app.post("/api/admin/notifications", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const { title, body, url, targetSegment, alsoSendEmail } = req.body || {};
    if (typeof title !== 'string' || !title.trim() || typeof body !== 'string' || !body.trim()) {
      return res.status(400).json({ success: false, error: 'Notification title and message body are required.' });
    }

    const safeUrl = url ? validateSafeNavigationUrl(String(url)) : null;
    if (url && String(url).trim() && !safeUrl) {
      return res.status(400).json({ success: false, error: 'URL must be a valid https:// link or relative / path.' });
    }

    try {
      const adminUser = (req as express.Request & { adminUser?: string }).adminUser || 'admin';
      const normalizedSegment = typeof targetSegment === 'string' && targetSegment.trim() ? targetSegment.trim() : 'all';
      const created = await db.createNotification({
        title: title.trim().slice(0, 180),
        body: body.trim().slice(0, 1000),
        url: safeUrl,
        targetSegment: normalizedSegment,
        sentBy: adminUser,
      });

      const [pushSubs, emailSubs] = await Promise.all([
        db.getPushSubscribers(500),
        db.getSubscribers(1000),
      ]);
      const pushReach = normalizedSegment === 'real_traders'
        ? pushSubs.filter((s) => s.isRealTrader).length
        : pushSubs.length;

      let emailsSent = 0;
      const emailOptedIn = emailSubs.filter((s) => s.consentMarketing).map((s) => s.email);
      if (alsoSendEmail && emailOptedIn.length > 0) {
        const smtp = getSmtpConfig();
        if (smtp.configured) {
          try {
            const transporter = nodemailer.createTransport({
              host: smtp.host,
              port: smtp.port,
              secure: smtp.secure,
              auth: { user: smtp.user, pass: smtp.pass },
            });
            for (const recipient of emailOptedIn) {
              try {
                await transporter.sendMail({
                  from: smtp.from,
                  to: recipient,
                  subject: title.trim(),
                  text: `${body.trim()}${safeUrl ? `\n\nLink: ${safeUrl}` : ''}\n\n---\nBynex Trader Alerts`,
                });
                emailsSent++;
              } catch {
                // continue sending remaining recipients
              }
            }
            await db.recordEmailBroadcast({
              subject: `[Push] ${title.trim()}`,
              body: body.trim(),
              recipientCount: emailOptedIn.length,
              sentCount: emailsSent,
              status: emailsSent === emailOptedIn.length ? 'sent' : 'partial_error',
              errorSummary: null,
              sentBy: adminUser,
            });
          } catch {
            // non-fatal for push publish
          }
        }
      }

      res.json({
        success: true,
        notification: created,
        deliverySummary: {
          pushSubscribersReached: pushReach,
          emailSubscribersMatched: emailOptedIn.length,
          emailsSent,
        },
      });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to publish notification' });
    }
  });

  app.delete("/api/admin/notifications/:id", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ success: false, error: 'Notification ID required' });
    try {
      const deleted = await db.deleteNotification(id);
      res.json({ success: true, deleted });
    } catch (err: unknown) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  // ============================================================================
  // Configurable KYC Verification Links (POI & POA)
  // ============================================================================
  const getDefaultKycLinks = () => ({
    poiUrl: (process.env.VITE_POI_KYC_URL || process.env.POI_KYC_URL || '').trim() || 'https://app.deriv.com/account/proof-of-identity',
    poaUrl: (process.env.VITE_POA_KYC_URL || process.env.POA_KYC_URL || '').trim() || 'https://app.deriv.com/account/proof-of-address',
  });

  app.get("/api/kyc-links", async (_req: express.Request, res: express.Response) => {
    try {
      const stored = await db.getKycLinks();
      const defaults = getDefaultKycLinks();
      const poiUrl = validateSafeNavigationUrl(stored?.poiUrl) || defaults.poiUrl;
      const poaUrl = validateSafeNavigationUrl(stored?.poaUrl) || defaults.poaUrl;
      res.json({
        success: true,
        poiUrl,
        poaUrl,
        updatedAt: stored?.updatedAt || null,
        updatedBy: stored?.updatedBy || null,
      });
    } catch (err: unknown) {
      const defaults = getDefaultKycLinks();
      res.json({
        success: true,
        poiUrl: defaults.poiUrl,
        poaUrl: defaults.poaUrl,
        updatedAt: null,
        updatedBy: null,
      });
    }
  });

  app.put("/api/admin/kyc-links", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const { poiUrl, poaUrl } = req.body || {};
    const defaults = getDefaultKycLinks();
    const rawPoi = typeof poiUrl === 'string' && poiUrl.trim() ? poiUrl.trim() : defaults.poiUrl;
    const rawPoa = typeof poaUrl === 'string' && poaUrl.trim() ? poaUrl.trim() : defaults.poaUrl;

    const safePoi = validateSafeNavigationUrl(rawPoi);
    const safePoa = validateSafeNavigationUrl(rawPoa);

    if (!safePoi || !safePoi.startsWith('https://')) {
      return res.status(400).json({ success: false, error: 'Verify Identity (POI) link must be a valid https:// URL.' });
    }
    if (!safePoa || !safePoa.startsWith('https://')) {
      return res.status(400).json({ success: false, error: 'Verify Address (POA) link must be a valid https:// URL.' });
    }

    try {
      const adminUser = (req as express.Request & { adminUser?: string }).adminUser || 'admin';
      const saved = await db.setKycLinks({ poiUrl: safePoi, poaUrl: safePoa, updatedBy: adminUser });
      return res.json({ success: true, ...saved });
    } catch (err: unknown) {
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Failed to save KYC links' });
    }
  });

  // ============================================================================
  // Configurable Cashier & Withdrawal Redirect URLs
  // ============================================================================
  const getDefaultCashierLinks = () => ({
    depositUsdUrl: 'https://home.deriv.com/dashboard/deposit?from=home&depositSheet=1&returnTo=%2Fhome&currency=USD',
    depositP2pUrl: 'https://dp2p.deriv.com/?operation=buy&lang=en&currency=USD',
    depositCryptoUrl: 'https://home.deriv.com/dashboard/deposit?from=home&depositSheet=1&returnTo=%2Fhome&flow=crypto',
    withdrawUsdUrl: 'https://home.deriv.com/dashboard/withdraw?from=home&returnTo=%2Fhome&currency=USD',
    withdrawP2pUrl: 'https://dp2p.deriv.com/?operation=sell&lang=en&currency=USD',
    withdrawCryptoUrl: 'https://home.deriv.com/dashboard/withdraw?from=home&returnTo=%2Fhome&flow=crypto',
  });

  app.get("/api/cashier-links", async (_req: express.Request, res: express.Response) => {
    const defaults = getDefaultCashierLinks();
    try {
      const stored = await db.getCashierLinks();
      res.json({
        success: true,
        depositUsdUrl: validateSafeNavigationUrl(stored?.depositUsdUrl) || defaults.depositUsdUrl,
        depositP2pUrl: validateSafeNavigationUrl(stored?.depositP2pUrl) || defaults.depositP2pUrl,
        depositCryptoUrl: validateSafeNavigationUrl(stored?.depositCryptoUrl) || defaults.depositCryptoUrl,
        withdrawUsdUrl: validateSafeNavigationUrl(stored?.withdrawUsdUrl) || defaults.withdrawUsdUrl,
        withdrawP2pUrl: validateSafeNavigationUrl(stored?.withdrawP2pUrl) || defaults.withdrawP2pUrl,
        withdrawCryptoUrl: validateSafeNavigationUrl(stored?.withdrawCryptoUrl) || defaults.withdrawCryptoUrl,
        updatedAt: stored?.updatedAt || null,
        updatedBy: stored?.updatedBy || null,
      });
    } catch {
      res.json({
        success: true,
        ...defaults,
        updatedAt: null,
        updatedBy: null,
      });
    }
  });

  app.put("/api/admin/cashier-links", requireAdminAuth, async (req: express.Request, res: express.Response) => {
    const body = req.body || {};
    const defaults = getDefaultCashierLinks();

    const pickUrl = (val: unknown, fallback: string) =>
      typeof val === 'string' && val.trim() ? val.trim() : fallback;

    const raw = {
      depositUsdUrl: pickUrl(body.depositUsdUrl, defaults.depositUsdUrl),
      depositP2pUrl: pickUrl(body.depositP2pUrl, defaults.depositP2pUrl),
      depositCryptoUrl: pickUrl(body.depositCryptoUrl, defaults.depositCryptoUrl),
      withdrawUsdUrl: pickUrl(body.withdrawUsdUrl, defaults.withdrawUsdUrl),
      withdrawP2pUrl: pickUrl(body.withdrawP2pUrl, defaults.withdrawP2pUrl),
      withdrawCryptoUrl: pickUrl(body.withdrawCryptoUrl, defaults.withdrawCryptoUrl),
    };

    const safe = {
      depositUsdUrl: validateSafeNavigationUrl(raw.depositUsdUrl),
      depositP2pUrl: validateSafeNavigationUrl(raw.depositP2pUrl),
      depositCryptoUrl: validateSafeNavigationUrl(raw.depositCryptoUrl),
      withdrawUsdUrl: validateSafeNavigationUrl(raw.withdrawUsdUrl),
      withdrawP2pUrl: validateSafeNavigationUrl(raw.withdrawP2pUrl),
      withdrawCryptoUrl: validateSafeNavigationUrl(raw.withdrawCryptoUrl),
    };

    const labels: Array<[keyof typeof safe, string]> = [
      ['depositUsdUrl', 'Deposit USD URL'],
      ['depositP2pUrl', 'P2P Deposit (Buy) URL'],
      ['depositCryptoUrl', 'Deposit Crypto URL'],
      ['withdrawUsdUrl', 'Withdraw USD URL'],
      ['withdrawP2pUrl', 'P2P Withdraw (Sell) URL'],
      ['withdrawCryptoUrl', 'Withdraw Crypto URL'],
    ];

    for (const [key, label] of labels) {
      const candidate = safe[key];
      if (!candidate || !candidate.startsWith('https://')) {
        return res.status(400).json({
          success: false,
          error: `${label} must be a valid https:// URL.`,
        });
      }
    }

    try {
      const adminUser = (req as express.Request & { adminUser?: string }).adminUser || 'admin';
      const saved = await db.setCashierLinks({
        depositUsdUrl: safe.depositUsdUrl!,
        depositP2pUrl: safe.depositP2pUrl!,
        depositCryptoUrl: safe.depositCryptoUrl!,
        withdrawUsdUrl: safe.withdrawUsdUrl!,
        withdrawP2pUrl: safe.withdrawP2pUrl!,
        withdrawCryptoUrl: safe.withdrawCryptoUrl!,
        updatedBy: adminUser,
      });
      return res.json({ success: true, ...saved });
    } catch (err: unknown) {
      return res.status(500).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to save Cashier & Withdrawal URLs',
      });
    }
  });

  // Legacy welcome endpoint kept harmless for older client calls
  app.post("/api/send-welcome-message", (_req: express.Request, res: express.Response) => {
    res.json({ success: true });
  });

  // AI Market Analysis Endpoint
  app.post("/api/ai-analyze", async (req: express.Request, res: express.Response) => {
    const { symbol, timeframe, candles, tradeIn } = req.body;

    if (!symbol || !candles || !Array.isArray(candles) || candles.length === 0) {
      return res.status(400).json({ error: "Missing required fields (symbol, candles)." });
    }

    try {
      const analysis = analyzeMarketData(symbol, timeframe, candles, tradeIn);
      return res.json({ success: true, analysis });
    } catch (err: unknown) {
      console.error("[TECHNICAL ANALYSIS ENGINE ERROR]", err);
      return res.status(500).json({ success: false, error: err instanceof Error ? err.message : "Failed to analyze market data." });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(rootDir, "dist");
    app.use((req, res, next) => {
      if (req.path.endsWith('.map') || /^\/server\.cjs/i.test(req.path)) {
        return res.status(404).end();
      }
      next();
    });
    app.use(express.static(distPath));
    app.get('*all', (_req: express.Request, res: express.Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    sessionStore.stop();
    await db.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => { void shutdown(); });
  process.on('SIGINT', () => { void shutdown(); });
}

startServer();

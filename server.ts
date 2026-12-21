import express from "express";
import session from "express-session";
import 'express-session';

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
import { fileURLToPath } from "url";
import archiver from "archiver";
import { GoogleGenAI, Type } from "@google/genai";
import fs from "fs";

import { analyzeMarketData } from "./services/technicalAnalysis.js";
import { LocalDatabase, LocalSessionStore } from "./server/localDb.js";

const _filename = typeof import.meta.url !== 'undefined' ? fileURLToPath(import.meta.url) : (typeof __filename !== 'undefined' ? __filename : '');
const _dirname = typeof import.meta.url !== 'undefined' ? path.dirname(_filename) : (typeof __dirname !== 'undefined' ? __dirname : '');
const rootDir = process.cwd();

// ============================================================================
// AI Icon Generation
// ============================================================================
async function ensureAppIcon() {
  const iconPath = path.join(rootDir, "public", "app-icon.png");
  if (fs.existsSync(iconPath)) return;

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: {
        parts: [{ text: "A professional, modern app icon for a trading application named 'Bynex Trader'. The icon should feature a sleek, stylized 'B' integrated with a rising candlestick chart. Color palette: Deep Navy Blue, Emerald Green, and crisp White. Minimalist, high-tech, premium feel. 1024x1024 resolution." }],
      },
      config: {
        imageConfig: { aspectRatio: "1:1", imageSize: "1K" },
      },
    });

    const candidates = response.candidates;
    if (!candidates || candidates.length === 0 || !candidates[0].content) return;

    const parts = candidates[0].content.parts;
    if (!parts) return;

    for (const part of parts) {
      if (part.inlineData && part.inlineData.data) {
        const buffer = Buffer.from(part.inlineData.data, 'base64');
        const publicDir = path.join(rootDir, "public");
        if (!fs.existsSync(publicDir)) {
          fs.mkdirSync(publicDir);
        }
        fs.writeFileSync(iconPath, buffer);
        console.log("App icon generated successfully");
      }
    }
  } catch (error: any) {
    if (error.message && (error.message.includes("API key not valid") || error.message.includes("400"))) {
      console.warn("Skipping app icon generation due to invalid API key.");
    } else {
      console.error("Failed to generate app icon:", error);
    }
  }
}

// ============================================================================
// Local Hostinger Database & Session Store (No external DB required)
// ============================================================================
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(rootDir, "data");

const localDb = new LocalDatabase(dataDir);
const sessionStore = new LocalSessionStore(dataDir, 24 * 60 * 60 * 1000);

// ============================================================================
// Express Application & API Routes
// ============================================================================
async function startServer() {
  await ensureAppIcon();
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

  app.use(express.json());
  
  // Request logging middleware
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      console.log(`[API] ${req.method} ${req.path}`);
    }
    next();
  });

  // API routes
  app.get("/api/download-source", (req: express.Request, res: express.Response) => {
    res.attachment("bynex-trader-source.zip");
    const archive = archiver("zip", { zlib: { level: 9 } });
    
    archive.on("error", (err) => {
      res.status(500).send({ error: err.message });
    });

    archive.pipe(res);

    // Append files from the root directory, ignoring node_modules, dist, and .git
    archive.glob("**/*", {
      cwd: rootDir,
      ignore: ["node_modules/**", "dist/**", ".git/**", "firebase-debug.log", "data/**"],
      dot: true
    });

    archive.finalize();
  });

  app.get("/api/health", (req: express.Request, res: express.Response) => {
    res.json({
      status: "ok",
      storage: "local",
      uptimeSec: Math.floor(process.uptime())
    });
  });

  // ============================================================================
  // Deriv OAuth Callback/Token endpoint
  // ============================================================================
  app.post("/api/deriv/token", async (req: express.Request, res: express.Response) => {
    const { code, code_verifier, redirect_uri } = req.body || {};
    const OAUTH_CLIENT_ID = (
      process.env.VITE_DERIV_CLIENT_ID ||
      process.env.VITE_DERIV_APP_ID ||
      '32FjINZV8sXfdKQcVvnZf'
    ).trim();
    
    // 1. Validation
    if (
      typeof code !== 'string' || !code.trim() ||
      typeof code_verifier !== 'string' || !code_verifier.trim() ||
      typeof redirect_uri !== 'string' || !redirect_uri.trim()
    ) {
      console.error("[AUTH ERROR] Missing required parameters for token exchange", { 
        hasCode: typeof code === 'string' && !!code.trim(), 
        hasVerifier: typeof code_verifier === 'string' && !!code_verifier.trim(), 
        hasRedirect: typeof redirect_uri === 'string' && !!redirect_uri.trim() 
      });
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

    console.log(`[AUTH] Initiating Token Exchange with Deriv.
      Code: ${code.substring(0, 5)}...
      Client: ${OAUTH_CLIENT_ID}
      Redirect: ${redirect_uri}`);

    try {
      // 2. Token request strictly as per Deriv OAuth 2.0 docs:
      // - POST to https://auth.deriv.com/oauth2/token
      // - application/x-www-form-urlencoded
      const tokenRequestParams = new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: OAUTH_CLIENT_ID,
        code: code.trim(),
        redirect_uri: redirect_uri.trim(),
        code_verifier: code_verifier.trim(),
      });

      const response = await fetch('https://auth.deriv.com/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: tokenRequestParams.toString(),
      });

      const data = await response.json();
      
      if (!response.ok) {
        console.error("[AUTH ERROR] Deriv token exchange failed:", {
          status: response.status,
          statusText: response.statusText,
          error: data.error,
          description: data.error_description
        });
        
        return res.status(response.status).json({ 
          error: data.error_description || data.error || 'Token exchange failed',
          details: data
        });
      }

      console.log("[AUTH SUCCESS] Token exchange completed successfully");

      // Deriv does not issue refresh tokens to third-party apps; store access token + expiry dynamically from expires_in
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
    } catch (error: any) {
      console.error("[AUTH CRITICAL ERROR] Exception during token exchange:", error);
      res.status(500).json({ 
        error: "Internal server error during authentication exchange", 
        message: error.message 
      });
    }
  });

  // ============================================================================
  // Deriv OAuth Callback Redirect Handler
  // ============================================================================
  app.get(["/callback", "/callback/"], (req: express.Request, res: express.Response) => {
    const queryString = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
    res.redirect("/" + queryString);
  });

  // ============================================================================
  // Session Recovery & Logout Routes
  // ============================================================================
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
    if (req.session) {
      req.session.destroy(() => {
        res.json({ success: true });
      });
    } else {
      res.json({ success: true });
    }
  });

  // ============================================================================
  // Cashier, Referrals & Balance Routes (Local Hostinger Database)
  // ============================================================================
  const handleCreateWithdrawal = async (req: express.Request, res: express.Response) => {
    const { userId, amount, method, details } = req.body || {};
    if (typeof userId !== 'string' || !userId.trim()) {
      return res.status(400).json({ success: false, error: "User ID is required" });
    }
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ success: false, error: "Invalid withdrawal amount" });
    }
    if (typeof method !== 'string' || !method.trim() || typeof details !== 'string' || !details.trim()) {
      return res.status(400).json({ success: false, error: "Withdrawal method and details are required" });
    }

    try {
      const record = await localDb.createWithdrawal({
        userId: userId.trim(),
        amount: parsedAmount,
        method: method.trim(),
        details: details.trim(),
      });
      res.json({ success: true, id: record.id, withdrawal: record });
    } catch (error: any) {
      const statusCode = error?.message === 'Insufficient balance' ? 400 : 500;
      res.status(statusCode).json({ success: false, error: error.message || "Failed to save withdrawal" });
    }
  };

  app.post("/api/w-requests", handleCreateWithdrawal);
  app.post("/api/withdrawals", handleCreateWithdrawal);

  const handleGetWithdrawals = async (_req: express.Request, res: express.Response) => {
    try {
      const data = localDb.getWithdrawals(50);
      res.json(data);
    } catch (error: any) {
      console.error("[API] Failed to fetch withdrawals from local DB:", error.message || error);
      res.status(500).json({ error: "Failed to read withdrawal database" });
    }
  };

  app.get("/api/w-requests", handleGetWithdrawals);
  app.get("/api/withdrawals", handleGetWithdrawals);

  const handleUpdateWithdrawal = async (req: express.Request, res: express.Response) => {
    const id = String(req.params.id || '').trim();
    const { status, rejectionReason } = req.body || {};
    if (!id || (status !== 'paid' && status !== 'rejected')) {
      return res.status(400).json({ success: false, error: "Valid withdrawal ID and status ('paid' or 'rejected') required" });
    }

    try {
      const updated = await localDb.updateWithdrawalStatus(
        id,
        status,
        typeof rejectionReason === 'string' ? rejectionReason : undefined
      );
      res.json({ success: true, withdrawal: updated });
    } catch (error: any) {
      const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
      res.status(statusCode).json({ success: false, error: error.message || "Failed to update withdrawal" });
    }
  };

  app.patch("/api/w-requests/:id", handleUpdateWithdrawal);
  app.patch("/api/withdrawals/:id", handleUpdateWithdrawal);

  app.get("/api/referral-balance/:userId", async (req: express.Request, res: express.Response) => {
    const userId = String(req.params.userId || '').trim();
    if (!userId) {
      return res.json({ balance: 0, totalReferrals: 0 });
    }
    try {
      const rec = localDb.getBalance(userId);
      res.json({
        balance: rec.balance,
        totalReferrals: rec.referralsCount,
        updatedAt: rec.updatedAt || null,
      });
    } catch (error) {
      console.error("Failed to fetch balance:", error);
      res.json({ balance: 0, totalReferrals: 0 });
    }
  });

  app.get("/api/admin/referrals", (_req: express.Request, res: express.Response) => {
    try {
      res.json({ success: true, ...localDb.getSummary() });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error.message || "Failed to load referral summary" });
    }
  });

  app.post("/api/process-trade", async (req: express.Request, res: express.Response) => {
    const { userId, contractId, profit, buyPrice, appId, referrerId } = req.body || {};
    if (typeof userId !== 'string' || !userId.trim() || !contractId) {
      return res.status(400).json({ error: "Missing data" });
    }
    const cleanUserId = userId.trim();
    const cleanReferrerId = (typeof referrerId === 'string' && referrerId.trim()) ? referrerId.trim() : null;

    // Exclude demo/virtual accounts from rewards (VRTC, VR, DOT)
    const upperId = cleanUserId.toUpperCase();
    if (upperId.startsWith('VRTC') || upperId.startsWith('VR') || upperId.startsWith('DOT')) {
      return res.json({ success: false, reason: "Demo trades are excluded from commission" });
    }

    // Only reward trades made through Bynex Trader app
    const envAppId = (process.env.VITE_DERIV_APP_ID || '').trim();
    const envClientId = (process.env.VITE_DERIV_CLIENT_ID || '').trim();
    const appStr = appId !== undefined && appId !== null ? String(appId).trim() : '';
    const ALLOWED_APP_IDS = [envAppId, envClientId, '32FjINZV8sXfdKQcVvnZf', '111810'].filter(Boolean);
    if (!appStr || !ALLOWED_APP_IDS.includes(appStr)) {
      return res.json({ success: false, reason: "External trade ignored" });
    }

    try {
      const cleanContractId = String(contractId).trim();
      const result = await localDb.processTradeCommission({
        userId: cleanUserId,
        contractId: cleanContractId,
        buyPrice: Number(buyPrice || 0),
        profit: Number(profit || 0),
        referrerId: cleanReferrerId,
      });

      res.json({ success: true, commission: result.commission, awardedTo: result.awardedTo });
    } catch (error: any) {
      const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 500;
      res.status(statusCode).json({ success: false, error: error.message || "Failed to record trade" });
    }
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
    } catch (err: any) {
      console.error("[TECHNICAL ANALYSIS ENGINE ERROR]", err);
      return res.status(500).json({ success: false, error: err.message || "Failed to analyze market data." });
    }
      
  });





  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production serving
    const distPath = path.join(rootDir, "dist");
    app.use(express.static(distPath));
    app.get('*all', (req: express.Request, res: express.Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    sessionStore.stop();
    process.exit(0);
  });
  process.on('SIGINT', async () => {
    sessionStore.stop();
    process.exit(0);
  });
}

startServer();

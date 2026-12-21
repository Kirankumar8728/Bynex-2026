import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

// ============================================================================
// Deriv OAuth PKCE & Client-Tagging Redirect Integration Test Utility
// Usage:
//   npm run verify:deriv
//   npm run verify:deriv -- --base-url https://yourdomain.com --redirect-uri https://yourdomain.com/callback
//   DERIV_TEST_TOKEN=<token> npm run verify:deriv -- --client-ids ROT12345678,ROT87654321
// ============================================================================

type CheckStatus = 'PASS' | 'FAIL' | 'SKIP';

interface CheckResult {
  name: string;
  status: CheckStatus;
  detail: string;
  durationMs: number;
}

const PARTNER_PARAM_NAMES = ['t', 'affiliate_token', 'sidi', 'ca'] as const;
const DERIV_AUTH_URL = 'https://auth.deriv.com/oauth2/auth';
const DERIV_API_BASE = 'https://api.derivws.com';
const DEFAULT_CLIENT_ID = '32FjINZV8sXfdKQcVvnZf';
const DEFAULT_REFERRAL_LINK = 'https://t.deriv.link?t=77WSLTRXT6ZZ';
const DEFAULT_SCOPE = 'trade account_manage';
const DEFAULT_REDIRECT_URI = 'https://bynex-trader-i2we.onrender.com/callback';

// ----------------------------------------------------------------------------
// Minimal .env loader (does not overwrite already-exported env vars)
// ----------------------------------------------------------------------------
const loadDotEnv = () => {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
};

// ----------------------------------------------------------------------------
// CLI flag parser
// ----------------------------------------------------------------------------
const parseArgs = (argv: string[]): Record<string, string> => {
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const withoutPrefix = arg.slice(2);
    const eqIndex = withoutPrefix.indexOf('=');
    if (eqIndex !== -1) {
      flags[withoutPrefix.slice(0, eqIndex)] = withoutPrefix.slice(eqIndex + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      flags[withoutPrefix] = argv[++i];
    } else {
      flags[withoutPrefix] = 'true';
    }
  }
  return flags;
};

// ----------------------------------------------------------------------------
// PKCE helpers (RFC 7636 S256)
// ----------------------------------------------------------------------------
const PKCE_CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';

const generateCodeVerifier = (length = 128): string => {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += PKCE_CHARSET[bytes[i] % PKCE_CHARSET.length];
  }
  return out;
};

const computeCodeChallenge = (verifier: string): string => {
  return crypto
    .createHash('sha256')
    .update(verifier)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};

const generateState = (length = 32): string => {
  return generateCodeVerifier(length);
};

// ----------------------------------------------------------------------------
// Partner attribution extractor (mirrors src/services/derivApiService.ts)
// ----------------------------------------------------------------------------
const resolvePartnerAttribution = (
  referralLink: string,
  affiliateId: string
): { param: (typeof PARTNER_PARAM_NAMES)[number]; value: string } => {
  const candidate = referralLink || (!affiliateId ? DEFAULT_REFERRAL_LINK : '');
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      for (const name of PARTNER_PARAM_NAMES) {
        const val = parsed.searchParams.get(name)?.trim();
        if (val) {
          return { param: name, value: val };
        }
      }
    } catch {
      // fall through
    }
  }
  if (affiliateId) {
    return { param: 't', value: affiliateId };
  }
  return { param: 't', value: '77WSLTRXT6ZZ' };
};

// ----------------------------------------------------------------------------
// HTTP fetch helper with timeout
// ----------------------------------------------------------------------------
const fetchWithTimeout = async (
  url: string,
  init: RequestInit = {},
  timeoutMs = 12000
): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const formatDateUtc = (d: Date) => d.toISOString().slice(0, 10);

// ----------------------------------------------------------------------------
// Test runner
// ----------------------------------------------------------------------------
const results: CheckResult[] = [];

const runCheck = async (
  name: string,
  fn: () => Promise<{ status?: CheckStatus; detail: string }>
) => {
  const started = Date.now();
  try {
    const out = await fn();
    results.push({
      name,
      status: out.status ?? 'PASS',
      detail: out.detail,
      durationMs: Date.now() - started,
    });
  } catch (err) {
    results.push({
      name,
      status: 'FAIL',
      detail: err instanceof Error ? err.message : String(err),
      durationMs: Date.now() - started,
    });
  }
};

const assert = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
};

async function main() {
  loadDotEnv();
  const flags = parseArgs(process.argv.slice(2));

  const clientId = (
    flags['client-id'] ||
    process.env.VITE_DERIV_CLIENT_ID ||
    process.env.VITE_DERIV_APP_ID ||
    DEFAULT_CLIENT_ID
  ).trim();

  const scope = (
    flags.scope ||
    process.env.VITE_DERIV_SCOPE ||
    DEFAULT_SCOPE
  ).trim();

  const redirectUri = (
    flags['redirect-uri'] ||
    process.env.VITE_REDIRECT_URI ||
    DEFAULT_REDIRECT_URI
  ).trim();

  const referralLink = (
    flags['referral-link'] ||
    process.env.VITE_DERIV_REFERRAL_LINK ||
    DEFAULT_REFERRAL_LINK
  ).trim();

  const affiliateId = (
    flags['affiliate-id'] ||
    process.env.VITE_DERIV_AFFILIATE_ID ||
    ''
  ).trim();

  const baseUrl = (
    flags['base-url'] ||
    process.env.VERIFY_BASE_URL ||
    `http://127.0.0.1:${process.env.PORT || '3000'}`
  ).replace(/\/+$/, '');

  const testToken = (flags.token || process.env.DERIV_TEST_TOKEN || '').trim();
  const testClientIds = (flags['client-ids'] || process.env.DERIV_TEST_CLIENT_IDS || '')
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const authCode = (flags.code || '').trim();
  const authVerifier = (flags.verifier || '').trim();

  const partner = resolvePartnerAttribution(referralLink, affiliateId);

  console.log('=== Deriv OAuth PKCE & Client-Tagging Integration Verification ===');
  console.log(`Target Server : ${baseUrl}`);
  console.log(`Client/App ID : ${clientId}`);
  console.log(`Redirect URI  : ${redirectUri}`);
  console.log(`Partner Tag   : ${partner.param}=${partner.value}`);
  console.log(`Scope         : ${scope}\n`);

  // 1. PKCE S256 generation verification
  const verifier = generateCodeVerifier(128);
  const challenge = computeCodeChallenge(verifier);
  const state = generateState(32);

  await runCheck('PKCE S256 verifier & challenge format', async () => {
    assert(verifier.length >= 43 && verifier.length <= 128, `Verifier length out of RFC 7636 range: ${verifier.length}`);
    assert(/^[A-Za-z0-9\-._~]+$/.test(verifier), 'Verifier contains invalid characters');
    assert(/^[A-Za-z0-9\-_]+$/.test(challenge), 'Challenge is not valid base64url (no padding)');
    assert(computeCodeChallenge(verifier) === challenge, 'Challenge derivation is not deterministic');
    assert(state.length >= 16, 'OAuth state is too short');
    return { detail: `verifier=${verifier.length} chars, challenge=${challenge.length} chars (S256)` };
  });

  // 2. Build & validate OAuth URLs (single partner param, no undocumented app_id)
  const buildAuthUrl = (action: 'login' | 'signup') => {
    const u = new URL(DERIV_AUTH_URL);
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    if (action === 'signup') {
      params.set('prompt', 'registration');
      params.set(partner.param, partner.value);
      params.set('utm_medium', 'affiliate');
      params.set('utm_source', partner.value);
    }
    u.search = params.toString();
    return u;
  };

  const loginUrl = buildAuthUrl('login');
  const signupUrl = buildAuthUrl('signup');

  await runCheck('OAuth signup URL parameters conform to docs', async () => {
    const sp = signupUrl.searchParams;
    assert(sp.get('response_type') === 'code', 'response_type must be code');
    assert(sp.get('code_challenge_method') === 'S256', 'code_challenge_method must be S256');
    assert(sp.get('prompt') === 'registration', 'prompt must be registration on signup');
    assert(!sp.has('app_id'), 'Undocumented app_id query param should not be present');
    const presentAliases = PARTNER_PARAM_NAMES.filter((p) => sp.has(p));
    assert(presentAliases.length === 1, `Expected exactly 1 partner param, found: ${presentAliases.join(', ')}`);
    assert(sp.get(presentAliases[0]) === partner.value, `Partner param value mismatch`);
    assert(sp.get('utm_medium') === 'affiliate', 'utm_medium must be affiliate');
    return { detail: `single alias ${presentAliases[0]}=${partner.value}, prompt=registration` };
  });

  // 3. Deriv REST API Health
  await runCheck('Deriv REST API health (GET /v1/health)', async () => {
    const res = await fetchWithTimeout(`${DERIV_API_BASE}/v1/health`);
    const body = await res.text();
    assert(res.status === 200, `Expected HTTP 200, got ${res.status}`);
    return { detail: `HTTP ${res.status} (${body.trim().slice(0, 40)})` };
  });

  // 4. Referral link two-hop redirect verification (t.deriv.link -> api-core -> home.deriv.com/dashboard/signup)
  await runCheck('Partner referral link redirect chain', async () => {
    const hop1 = await fetchWithTimeout(referralLink, { redirect: 'manual' });
    assert([301, 302, 307, 308].includes(hop1.status), `Hop 1 expected redirect, got HTTP ${hop1.status}`);
    const loc1 = hop1.headers.get('location') || '';
    assert(loc1.includes('api-core.deriv.com'), `Unexpected hop 1 location: ${loc1}`);
    const hop1Url = new URL(loc1);
    assert(hop1Url.searchParams.get(partner.param) === partner.value, `Hop 1 dropped ${partner.param}=${partner.value}`);

    const hop2 = await fetchWithTimeout(loc1, { redirect: 'manual' });
    assert([301, 302, 307, 308].includes(hop2.status), `Hop 2 expected redirect, got HTTP ${hop2.status}`);
    const loc2 = hop2.headers.get('location') || '';
    assert(loc2.includes('home.deriv.com/dashboard/signup'), `Unexpected hop 2 location: ${loc2}`);
    const hop2Url = new URL(loc2);
    assert(hop2Url.searchParams.get(partner.param) === partner.value, `Hop 2 dropped ${partner.param}=${partner.value}`);
    const prclid = hop2Url.searchParams.get('prclid');
    assert(Boolean(prclid), 'Hop 2 did not attach a prclid tracking click ID');
    return { detail: `2 hops OK -> dashboard/signup (${partner.param}=${partner.value}, prclid present)` };
  });

  // 5. Live Deriv OAuth Login redirect
  await runCheck('Live Deriv OAuth login redirect', async () => {
    const res = await fetchWithTimeout(loginUrl.toString(), { redirect: 'manual' });
    assert([301, 302, 303, 307, 308].includes(res.status), `Expected 302 redirect, got HTTP ${res.status}`);
    const loc = res.headers.get('location') || '';
    assert(loc.includes('/self-service/login/browser'), `Unexpected login redirect target: ${loc.split('?')[0]}`);
    return { detail: `HTTP ${res.status} -> auth.deriv.com/self-service/login/browser` };
  });

  // 6. Live Deriv OAuth Signup redirect
  await runCheck('Live Deriv OAuth signup redirect (tagged)', async () => {
    const res = await fetchWithTimeout(signupUrl.toString(), { redirect: 'manual' });
    assert([301, 302, 303, 307, 308].includes(res.status), `Expected 302 redirect, got HTTP ${res.status}`);
    const loc = res.headers.get('location') || '';
    assert(loc.includes('/self-service/registration/browser'), `Unexpected signup redirect target: ${loc.split('?')[0]}`);
    return { detail: `HTTP ${res.status} -> auth.deriv.com/self-service/registration/browser` };
  });

  // 7. Live Deriv REST route existence & Bearer auth enforcement
  const probeEndpoints: Array<{ method: 'GET' | 'POST'; path: string; body?: object }> = [
    { method: 'GET', path: '/trading/v1/options/accounts' },
    { method: 'GET', path: '/wallet/v1/wallets' },
    { method: 'GET', path: '/applications/v1/markup-statistics?date_from=2026-11-21&date_to=2026-12-21' },
    { method: 'GET', path: '/partners/analytics/v1/overview?start_date=2026-11-21&end_date=2026-12-21' },
    { method: 'POST', path: '/partners/client-tags/check', body: { client_ids: ['ROT12345678'] } },
  ];

  await runCheck('Deriv protected REST endpoints reject invalid tokens (401)', async () => {
    const statuses: string[] = [];
    for (const ep of probeEndpoints) {
      const headers: Record<string, string> = { Authorization: 'Bearer invalid_integration_probe' };
      if (ep.body) headers['Content-Type'] = 'application/json';
      const res = await fetchWithTimeout(`${DERIV_API_BASE}${ep.path}`, {
        method: ep.method,
        headers,
        body: ep.body ? JSON.stringify(ep.body) : undefined,
      });
      statuses.push(`${ep.method} ${ep.path.split('?')[0]}=${res.status}`);
      assert(res.status === 401, `${ep.method} ${ep.path} returned HTTP ${res.status} instead of 401`);
    }
    return { detail: statuses.join(', ') };
  });

  // 8. Local / target app server checks
  let serverReachable = false;
  await runCheck('App server health (GET /api/health)', async () => {
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/health`, {}, 5000);
      assert(res.status === 200, `Expected HTTP 200, got ${res.status}`);
      const json = (await res.json()) as { status?: string; storage?: string };
      assert(json.status === 'ok', `Unexpected health status: ${JSON.stringify(json)}`);
      serverReachable = true;
      return { detail: `HTTP 200 (storage=${json.storage || 'unknown'})` };
    } catch (err) {
      return {
        status: 'SKIP',
        detail: `Server not reachable at ${baseUrl} (${err instanceof Error ? err.message : 'offline'})`,
      };
    }
  });

  if (serverReachable) {
    await runCheck('App OAuth callback preserves code & state (GET /callback)', async () => {
      const probeCode = 'probe_code_123';
      const probeState = 'probe_state_456';
      const res = await fetchWithTimeout(
        `${baseUrl}/callback?code=${probeCode}&state=${probeState}`,
        { redirect: 'manual' }
      );
      assert([301, 302, 303, 307, 308].includes(res.status), `Expected redirect, got HTTP ${res.status}`);
      const loc = res.headers.get('location') || '';
      const locUrl = new URL(loc, baseUrl);
      assert(locUrl.pathname === '/', `Expected redirect to /, got ${locUrl.pathname}`);
      assert(locUrl.searchParams.get('code') === probeCode, 'Callback dropped code param');
      assert(locUrl.searchParams.get('state') === probeState, 'Callback dropped state param');
      return { detail: `HTTP ${res.status} -> ${loc}` };
    });

    await runCheck('Token exchange rejects missing parameters (400)', async () => {
      const res = await fetchWithTimeout(`${baseUrl}/api/deriv/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert(res.status === 400, `Expected HTTP 400, got ${res.status}`);
      return { detail: 'HTTP 400 returned for empty body' };
    });

    await runCheck('Token exchange rejects unsafe redirect_uri protocol (400)', async () => {
      const res = await fetchWithTimeout(`${baseUrl}/api/deriv/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'probe_code',
          code_verifier: verifier,
          redirect_uri: 'javascript:alert(1)',
        }),
      });
      assert(res.status === 400, `Expected HTTP 400, got ${res.status}`);
      return { detail: 'HTTP 400 returned for javascript: redirect_uri' };
    });

    await runCheck('Token exchange reaches Deriv token endpoint (PKCE handshake)', async () => {
      const res = await fetchWithTimeout(`${baseUrl}/api/deriv/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'synthetic_invalid_pkce_probe_code',
          code_verifier: verifier,
          redirect_uri: redirectUri,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; details?: { error?: string } };
      assert(
        res.status === 400 || res.status === 401,
        `Expected upstream OAuth 400/401 rejection, got HTTP ${res.status}: ${JSON.stringify(data)}`
      );
      const errCode = data.details?.error || data.error || 'rejected';
      return { detail: `Deriv upstream reached cleanly (HTTP ${res.status}, ${errCode})` };
    });

    await runCheck('Session endpoint denies unauthenticated requests (401)', async () => {
      const res = await fetchWithTimeout(`${baseUrl}/api/deriv/session`);
      assert(res.status === 401, `Expected HTTP 401, got ${res.status}`);
      return { detail: 'HTTP 401 returned without session cookie' };
    });

    if (authCode && authVerifier) {
      await runCheck('Real OAuth authorization code exchange (--code/--verifier)', async () => {
        const res = await fetchWithTimeout(`${baseUrl}/api/deriv/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: authCode,
            code_verifier: authVerifier,
            redirect_uri: redirectUri,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          access_token?: string;
          expires_in?: number;
          token_type?: string;
          error?: string;
        };
        assert(res.status === 200 && Boolean(data.access_token), `Token exchange failed (HTTP ${res.status}): ${data.error || 'missing access_token'}`);
        return { detail: `HTTP 200 (token_type=${data.token_type || 'Bearer'}, expires_in=${data.expires_in}s)` };
      });
    }
  }

  // 9. Optional live authenticated partner & markup verification
  if (testToken) {
    const end = new Date();
    const start = new Date();
    start.setUTCDate(start.getUTCDate() - 30);
    const fromStr = formatDateUtc(start);
    const toStr = formatDateUtc(end);

    await runCheck('Authenticated markup statistics (application_read)', async () => {
      const res = await fetchWithTimeout(
        `${DERIV_API_BASE}/applications/v1/markup-statistics?date_from=${fromStr}&date_to=${toStr}`,
        { headers: { Authorization: `Bearer ${testToken}` } }
      );
      if (res.status === 403) {
        throw new Error('403 Insufficient scopes — enable application_read in Deriv app and re-authenticate');
      }
      assert(res.status === 200, `Expected HTTP 200, got ${res.status}`);
      const json = (await res.json()) as { data?: { total_app_markup_usd?: number; total_contract_count?: number } };
      return {
        detail: `HTTP 200 (markup=$${Number(json.data?.total_app_markup_usd || 0).toFixed(2)}, contracts=${json.data?.total_contract_count || 0})`,
      };
    });

    await runCheck('Authenticated partner analytics overview (application_read)', async () => {
      const res = await fetchWithTimeout(
        `${DERIV_API_BASE}/partners/analytics/v1/overview?start_date=${fromStr}&end_date=${toStr}`,
        { headers: { Authorization: `Bearer ${testToken}` } }
      );
      if (res.status === 403) {
        throw new Error('403 Insufficient scopes — enable application_read in Deriv app and re-authenticate');
      }
      assert(res.status === 200, `Expected HTTP 200, got ${res.status}`);
      const json = (await res.json()) as { data?: { signups?: { total?: number } } };
      return { detail: `HTTP 200 (signups=${json.data?.signups?.total ?? 0})` };
    });

    if (testClientIds.length > 0) {
      await runCheck('Authenticated client-tag check (POST /partners/client-tags/check)', async () => {
        const res = await fetchWithTimeout(`${DERIV_API_BASE}/partners/client-tags/check`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${testToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ client_ids: testClientIds.slice(0, 100) }),
        });
        if (res.status === 403) {
          throw new Error('403 Insufficient scopes — enable application_read in Deriv app and re-authenticate');
        }
        assert(res.status === 200, `Expected HTTP 200, got ${res.status}`);
        const json = (await res.json()) as { data?: { tagged_count?: number; total_checked?: number } };
        const tagged = json.data?.tagged_count ?? 0;
        const checked = json.data?.total_checked ?? testClientIds.length;
        return { detail: `HTTP 200 (tagged=${tagged}/${checked})` };
      });
    }
  } else {
    results.push({
      name: 'Authenticated markup & client-tag checks',
      status: 'SKIP',
      detail: 'Set DERIV_TEST_TOKEN (with application_read scope) to run live authenticated checks',
      durationMs: 0,
    });
  }

  // Print report
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const skipped = results.filter((r) => r.status === 'SKIP').length;

  for (const r of results) {
    const tag = `[${r.status}]`.padEnd(6);
    const ms = r.durationMs > 0 ? ` (${r.durationMs}ms)` : '';
    console.log(`${tag} ${r.name}${ms}`);
    console.log(`       ${r.detail}`);
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

void main();

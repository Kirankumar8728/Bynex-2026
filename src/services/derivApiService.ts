// Fetch environment variables with fallbacks
// Note: In Vite, variables must be prefixed with VITE_ to be available on the client side.
const envClientId = (import.meta.env.VITE_DERIV_CLIENT_ID || '').trim();
const envAppId = (import.meta.env.VITE_DERIV_APP_ID || '').trim();

// Per Deriv OAuth docs, Deriv-App-ID and OAuth client_id are the same application identifier.
export const OAUTH_CLIENT_ID = envClientId || envAppId || '33xFQTNLPkYu8CHmWGiE2';
export const NEW_APP_ID = envAppId || envClientId || OAUTH_CLIENT_ID;

// Per https://developers.deriv.com/docs/intro/oauth/ — four equivalent tracking token aliases.
const PARTNER_PARAM_NAMES = ['t', 'affiliate_token', 'sidi', 'ca'] as const;
type PartnerParamName = (typeof PARTNER_PARAM_NAMES)[number];

const ENV_AFFILIATE_ID = (import.meta.env.VITE_DERIV_AFFILIATE_ID || '').trim();
const ENV_UTM_CAMPAIGN = (
  import.meta.env.VITE_DERIV_UTM_CAMPAIGN ||
  import.meta.env.VITE_UTM_CAMPAIGN ||
  ''
).trim();
const ENV_UTM_SOURCE = (import.meta.env.VITE_DERIV_UTM_SOURCE || '').trim();

/**
 * Resolves a single official Deriv partner attribution parameter from VITE_DERIV_AFFILIATE_ID.
 * Per Deriv OAuth docs, send only ONE of: t, affiliate_token, sidi, or ca.
 */
export const getPartnerAttribution = (): { param: PartnerParamName; value: string } => {
  if (ENV_AFFILIATE_ID) {
    return { param: 't', value: ENV_AFFILIATE_ID };
  }

  return { param: 't', value: '5ED26KT6JD4S' };
};

export const SIGNUP_REQUIRED_SCOPES = ['trade', 'account_manage', 'payment'] as const;
export const FULL_OAUTH_SCOPE = SIGNUP_REQUIRED_SCOPES.join(' ');

export const OAUTH_SCOPE = (
  import.meta.env.VITE_DERIV_SCOPE || FULL_OAUTH_SCOPE
).trim();

export const buildFullPermissionScope = (baseScope: string = OAUTH_SCOPE): string => {
  const tokens = baseScope.split(/\s+/).filter(Boolean);
  for (const required of SIGNUP_REQUIRED_SCOPES) {
    if (!tokens.includes(required)) {
      tokens.push(required);
    }
  }
  return tokens.join(' ');
};

export const hasPaymentScopeConfigured = (): boolean => {
  return OAUTH_SCOPE.split(/\s+/).filter(Boolean).includes('payment');
};

export const buildScopeWithPayment = (baseScope: string = OAUTH_SCOPE): string => {
  return buildFullPermissionScope(baseScope);
};

export interface ProfileLinksConfig {
  poiUrl: string;
  poaUrl: string;
  personalDetailsUrl: string;
  homeAddressUrl: string;
  additionalInformationUrl: string;
  taxInformationUrl: string;
  financialAssessmentUrl: string;
  helpCentreUrl: string;
}

declare const __PROFILE_ENV_LINKS__: Partial<ProfileLinksConfig> | undefined;

const ENV_PROFILE_LINKS: Partial<ProfileLinksConfig> =
  typeof __PROFILE_ENV_LINKS__ !== 'undefined' && __PROFILE_ENV_LINKS__ ? __PROFILE_ENV_LINKS__ : {};

export const DEFAULT_POI_KYC_URL =
  (ENV_PROFILE_LINKS.poiUrl || '').trim() || 'https://home.deriv.com/dashboard/profile/kyc/poi';
export const DEFAULT_POA_KYC_URL =
  (ENV_PROFILE_LINKS.poaUrl || '').trim() || 'https://home.deriv.com/dashboard/profile/kyc/poa';

export const DEFAULT_PROFILE_LINKS: ProfileLinksConfig = {
  poiUrl: DEFAULT_POI_KYC_URL,
  poaUrl: DEFAULT_POA_KYC_URL,
  personalDetailsUrl:
    (ENV_PROFILE_LINKS.personalDetailsUrl || '').trim() ||
    'https://home.deriv.com/dashboard/profile/personal-details',
  homeAddressUrl:
    (ENV_PROFILE_LINKS.homeAddressUrl || '').trim() ||
    'https://home.deriv.com/dashboard/profile/home-address',
  additionalInformationUrl:
    (ENV_PROFILE_LINKS.additionalInformationUrl || '').trim() ||
    'https://home.deriv.com/dashboard/profile/additional-information',
  taxInformationUrl:
    (ENV_PROFILE_LINKS.taxInformationUrl || '').trim() ||
    'https://home.deriv.com/dashboard/profile/tax-information',
  financialAssessmentUrl:
    (ENV_PROFILE_LINKS.financialAssessmentUrl || '').trim() ||
    'https://home.deriv.com/dashboard/profile/financial-assessment',
  helpCentreUrl:
    (ENV_PROFILE_LINKS.helpCentreUrl || '').trim() ||
    'https://deriv.com/help-centre',
};

export interface CashierRedirectLinks {
  depositUsdUrl: string;
  depositP2pUrl: string;
  depositCryptoUrl: string;
  withdrawUsdUrl: string;
  withdrawP2pUrl: string;
  withdrawCryptoUrl: string;
}

export const DEFAULT_CASHIER_LINKS: CashierRedirectLinks = {
  depositUsdUrl: 'https://home.deriv.com/dashboard/deposit?from=home&depositSheet=1&returnTo=%2Fhome&currency=USD',
  depositP2pUrl: 'https://dp2p.deriv.com/?operation=buy&lang=en&currency=USD',
  depositCryptoUrl: 'https://home.deriv.com/dashboard/deposit?from=home&depositSheet=1&returnTo=%2Fhome&flow=crypto',
  withdrawUsdUrl: 'https://home.deriv.com/dashboard/withdraw?from=home&returnTo=%2Fhome&currency=USD',
  withdrawP2pUrl: 'https://dp2p.deriv.com/?operation=sell&lang=en&currency=USD',
  withdrawCryptoUrl: 'https://home.deriv.com/dashboard/withdraw?from=home&returnTo=%2Fhome&flow=crypto',
};

/**
 * Strictly validates that an external or API-supplied URL uses HTTPS protocol.
 */
export const validateSafeHttpsUrl = (rawUrl?: string | null): string | null => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
};

/**
 * Dynamically determines the redirect URI based on current environment.
 */
export const getRedirectUri = () => {
  const configuredUri = (import.meta.env.VITE_REDIRECT_URI || '').trim();

  if (configuredUri) {
    return configuredUri;
  }

  if (typeof window !== 'undefined') {
    return `${window.location.origin}/callback`;
  }

  return 'http://localhost:3000/callback';
};

const API_BASE_URL = 'https://api.derivws.com';

// ============================================================================
// Types & Errors
// ============================================================================
export interface DerivTokenResponse {
  access_token: string;
  expires_in: number;
  token_type: string;
}

export class DerivApiError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'DerivApiError';
    this.status = status;
    this.code = code;
  }
}

const parseRestError = async (response: Response, fallbackMessage: string): Promise<DerivApiError> => {
  const data = await response.json().catch(() => ({}));
  const firstErr = Array.isArray(data?.errors) ? data.errors[0] : undefined;
  const message = firstErr?.message || data?.error || data?.message || `${fallbackMessage}: ${response.status}`;
  return new DerivApiError(message, response.status, firstErr?.code);
};

// ============================================================================
// Internal Helpers
// ============================================================================
/**
 * Builds auth headers per Deriv API spec:
 * - OAuth 2.0 Bearer tokens identify the app automatically (`Deriv-App-ID` is not required).
 * - Personal Access Tokens (PATs) require `Deriv-App-ID`.
 */
export const getAuthHeaders = (
  token: string,
  options?: { isPat?: boolean; includeContentType?: boolean }
): Record<string, string> => {
  const headers: Record<string, string> = {
    'Authorization': `Bearer ${token}`,
  };
  if (options?.isPat && NEW_APP_ID) {
    headers['Deriv-App-ID'] = NEW_APP_ID;
  }
  if (options?.includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
};

// ============================================================================
// OAuth Flow (Backend Exchange)
// ============================================================================

/**
 * Exchanges an authorization code for an access token using the backend API.
 * This is performed server-side to protect sensitive data like the code_verifier.
 */
export const exchangeCodeForToken = async (code: string, codeVerifier: string): Promise<DerivTokenResponse> => {
  // Use the same redirect URI used to get the authorization code
  const redirectUri = getRedirectUri();
  
  const response = await fetch('/api/deriv/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
    }),
  });

  if (!response.ok) {
    const err = await parseRestError(response, 'Failed to exchange token');
    if (import.meta.env.DEV) {
      console.error(`[AUTH SERVICE] Token exchange failed: ${err.message}`);
    }
    throw err;
  }

  return response.json();
};

// ============================================================================
// Account Management (REST APIs)
// ============================================================================
export const getOtpUrl = async (accountId: string, token: string): Promise<string> => {
  try {
    const response = await fetch(`${API_BASE_URL}/trading/v1/options/accounts/${encodeURIComponent(accountId)}/otp`, {
      method: 'POST',
      headers: getAuthHeaders(token),
    });

    if (!response.ok) {
      throw await parseRestError(response, 'Failed to get OTP for WebSocket');
    }

    const data = await response.json();
    return data.data.url; 
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Failed to fetch OTP');
  }
};

export interface DerivAccount {
  loginid: string;
  balance: number;
  currency: string;
  email: string;
  is_virtual: boolean;
  client_id?: string;
  name?: string;
}

export const isDemoAccount = (loginid?: string, accountType?: string, isVirtual?: boolean): boolean => {
  if (!loginid) return Boolean(isVirtual);
  const id = String(loginid).toUpperCase().trim();
  if (id.startsWith('DOT') || id.startsWith('VR')) return true;
  if (id.startsWith('ROT') || id.startsWith('CR') || id.startsWith('MF')) return false;
  if (accountType === 'demo') return true;
  if (accountType === 'real') return false;
  return Boolean(isVirtual);
};

export const getAccountsInfo = async (token: string): Promise<DerivAccount[]> => {
  try {
    const response = await fetch(`${API_BASE_URL}/trading/v1/options/accounts`, { 
      method: 'GET',
      headers: getAuthHeaders(token),
    });

    if (!response.ok) {
      throw await parseRestError(response, 'Failed to fetch account info');
    }

    const json = await response.json();
    if (!json.data || json.data.length === 0) {
      throw new DerivApiError('No accounts found', 404);
    }

    // Map to the shape expected by useDeriv
    return json.data.map((data: Record<string, unknown>) => {
      const accountId = String(data.account_id || data.loginid || '');
      const accountType = data.account_type ? String(data.account_type) : undefined;
      const isVirtualFlag = typeof data.is_virtual === 'boolean' ? data.is_virtual : undefined;
      const rawClientId = data.client_id ?? data.user_id ?? data.crm_id;
      const clientId = rawClientId !== undefined && rawClientId !== null && String(rawClientId).trim()
        ? String(rawClientId).trim()
        : undefined;
      const name = data.name ? String(data.name).trim() : undefined;

      return {
        loginid: accountId,
        balance: Number(data.balance),
        currency: String(data.currency),
        email: data.email ? String(data.email) : '', 
        is_virtual: isDemoAccount(accountId, accountType, isVirtualFlag),
        ...(clientId ? { client_id: clientId } : {}),
        ...(name ? { name } : {}),
      };
    });
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Network error fetching account info');
  }
};

export const resetDemoBalanceRest = async (accountId: string, token: string): Promise<Record<string, unknown>> => {
  try {
    const response = await fetch(`${API_BASE_URL}/trading/v1/options/accounts/${encodeURIComponent(accountId)}/reset-demo-balance`, {
      method: 'POST',
      headers: getAuthHeaders(token, { includeContentType: true }),
    });
    
    if (!response.ok) {
      throw await parseRestError(response, 'Failed to reset demo balance');
    }

    return await response.json();
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Network error resetting balance');
  }
};

export const createRealAccountRest = async (
  token: string,
  params: { currency?: string; group?: string; account_type?: 'real' | 'demo' } = {}
): Promise<Record<string, unknown>> => {
  try {
    const response = await fetch(`${API_BASE_URL}/trading/v1/options/accounts`, {
      method: 'POST',
      headers: getAuthHeaders(token, { includeContentType: true }),
      body: JSON.stringify({
        currency: params.currency || 'USD',
        group: params.group || 'row',
        account_type: params.account_type || 'real',
      }),
    });

    if (!response.ok) {
      throw await parseRestError(response, 'Failed to create real account');
    }

    return await response.json();
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Network error creating real account');
  }
};

// ============================================================================
// Deriv Wallet Management & Payments (REST APIs)
// Specifications: https://developers.deriv.com/llms/wallet-list.md
// and https://developers.deriv.com/llms/wallet-transactions.md
// Requires OAuth scope: `payment`
// ============================================================================

export interface WalletCurrencyBalance {
  balance: string;
  input: string;
  output: string;
}

export interface WalletTotalBalance {
  converted_to: string;
  approximate_total_balance: string;
  approximate_total_input: string;
  approximate_total_output: string;
}

export interface Wallet {
  wallet_id: string;
  type: 'main' | 'p2p' | 'partner' | 'payment_agent' | string;
  balances: Record<string, WalletCurrencyBalance>;
  total_balance?: WalletTotalBalance;
}

export interface WalletListResponse {
  data: Wallet[];
}

export interface WalletTransactionMetadata {
  transaction_status: string;
  transaction_gross_amount: string;
  transaction_net_amount: string;
  transaction_currency: string;
  source_client_id?: string;
  source_wallet_type?: string;
  destination_client_id?: string;
  destination_wallet_type?: string;
}

export interface WalletTransaction {
  request_id: string;
  transaction_id: number;
  timestamp: string;
  category: 'deposit' | 'withdrawal' | string;
  channel: 'cashier' | 'payment_agent' | string;
  metadata: WalletTransactionMetadata;
}

export interface WalletTransactionsLinks {
  self: string | null;
  next: string | null;
  prev: string | null;
  first: string | null;
}

export interface WalletTransactionsEnvelope {
  start_date_time: string | null;
  end_date_time: string | null;
  transactions: WalletTransaction[];
}

export interface WalletTransactionsResponse {
  data: WalletTransactionsEnvelope | WalletTransaction[];
  links?: WalletTransactionsLinks;
}

export interface PaymentAgent {
  name: string;
  paymentagent_loginid: string;
  currencies: string;
  deposit_commission?: string | number;
  withdrawal_commission?: string | number;
  min_withdrawal?: string | number;
  max_withdrawal?: string | number;
  summary?: string;
  further_information?: string;
  supported_payment_methods?: Array<{ payment_method?: string } | string>;
  urls?: Array<{ url?: string } | string>;
  phone_numbers?: Array<{ phone_number?: string } | string>;
  email?: string;
}

export interface PlatformTransferParams {
  account_id: string;
  amount: string | number;
  currency: string;
  direction: 'from_wallet' | 'to_wallet';
  request_id?: string;
}

/**
 * Lists wallets for the authenticated client using GET /wallet/v1/wallets
 */
export const getWalletList = async (
  token: string,
  conversionCurrency?: string
): Promise<Wallet[]> => {
  try {
    const url = new URL(`${API_BASE_URL}/wallet/v1/wallets`);
    if (conversionCurrency) {
      url.searchParams.set('conversion_currency', conversionCurrency.toUpperCase());
    }

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: getAuthHeaders(token),
    });

    if (!response.ok) {
      throw await parseRestError(response, 'Failed to fetch wallet list');
    }

    const json: WalletListResponse = await response.json();
    return json.data || [];
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Network error fetching wallet list');
  }
};

/**
 * Transfers funds between main Wallet and a Trading Platform account via POST /wallet/v1/transfers/platforms
 */
export const transferPlatformFundsRest = async (
  token: string,
  params: PlatformTransferParams
): Promise<Record<string, unknown>> => {
  try {
    const reqId = params.request_id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `tr_${Date.now()}`);
    const response = await fetch(`${API_BASE_URL}/wallet/v1/transfers/platforms`, {
      method: 'POST',
      headers: getAuthHeaders(token, { includeContentType: true }),
      body: JSON.stringify({
        account_id: params.account_id,
        amount: Number(params.amount),
        currency: params.currency.toUpperCase(),
        direction: params.direction,
        request_id: reqId,
      }),
    });

    if (!response.ok) {
      throw await parseRestError(response, 'Failed to execute wallet transfer');
    }

    return await response.json();
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Network error executing wallet transfer');
  }
};

/**
 * Lists authorized Deriv Payment Agents via GET /payment-agents/v1/agents
 */
export const getPaymentAgentsRest = async (
  token: string,
  params: { currency?: string; country?: string; page?: number; per_page?: number } = {}
): Promise<PaymentAgent[]> => {
  try {
    const url = new URL(`${API_BASE_URL}/payment-agents/v1/agents`);
    if (params.currency) url.searchParams.set('currency', params.currency.toUpperCase());
    if (params.country) url.searchParams.set('country', params.country.toLowerCase());
    if (params.page) url.searchParams.set('page', String(params.page));
    if (params.per_page) url.searchParams.set('per_page', String(params.per_page));

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: getAuthHeaders(token),
    });

    if (!response.ok) {
      throw await parseRestError(response, 'Failed to fetch payment agents');
    }

    const json = await response.json();
    const list = Array.isArray(json?.data?.list)
      ? json.data.list
      : Array.isArray(json?.data?.agents)
        ? json.data.agents
        : Array.isArray(json?.data)
          ? json.data
          : [];
    return list as PaymentAgent[];
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Network error fetching payment agents');
  }
};

export interface PaymentAgentTransferResult {
  status: 'complete' | 'pending' | 'dry_run_ok' | string;
  transaction_id?: string | number | null;
  request_id?: string;
  client_id?: string;
  amount?: string | number;
  currency?: string;
}

/**
 * Executes or dry-runs a Payment Agent transfer into a user's Deriv wallet
 * via POST /payment-agents/v1/transfer (requires `payment` scope)
 */
export const paymentAgentTransferRest = async (
  token: string,
  params: {
    to_nickname: string;
    amount: number | string;
    currency: string;
    dry_run?: boolean;
  }
): Promise<PaymentAgentTransferResult> => {
  try {
    const response = await fetch(`${API_BASE_URL}/payment-agents/v1/transfer`, {
      method: 'POST',
      headers: getAuthHeaders(token, { includeContentType: true }),
      body: JSON.stringify({
        to_nickname: params.to_nickname.trim(),
        amount: Number(params.amount),
        currency: params.currency.toUpperCase(),
        dry_run: Boolean(params.dry_run),
      }),
    });

    if (!response.ok) {
      throw await parseRestError(response, 'Failed to transfer to Deriv wallet');
    }

    const json = await response.json();
    return (json?.data || json) as PaymentAgentTransferResult;
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Network error transferring to Deriv wallet');
  }
};

export const getPaymentAgentTransferStatusRest = async (
  token: string,
  requestId: string
): Promise<PaymentAgentTransferResult> => {
  try {
    const response = await fetch(
      `${API_BASE_URL}/payment-agents/v1/transfer/${encodeURIComponent(requestId.trim())}`,
      {
        method: 'GET',
        headers: getAuthHeaders(token),
      }
    );

    if (!response.ok) {
      throw await parseRestError(response, 'Failed to check transfer status');
    }

    const json = await response.json();
    return (json?.data || json) as PaymentAgentTransferResult;
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Network error checking transfer status');
  }
};

/**
 * Lists transactions for a specific wallet type using GET /wallet/v1/transactions/{wallet_type}
 * Uses `per_page` (100-1000) and sends only `page_cursor` when paginating.
 */
export const getWalletTransactions = async (
  token: string,
  walletType: string = 'main',
  params?: {
    request_id?: string;
    transaction_currency?: string;
    start_date_time?: string;
    end_date_time?: string;
    page_cursor?: string;
    per_page?: number;
    limit?: number;
  }
): Promise<WalletTransactionsResponse> => {
  try {
    const safeWalletType = ['main', 'p2p', 'partner', 'payment_agent'].includes(walletType)
      ? walletType
      : 'main';
    const url = new URL(`${API_BASE_URL}/wallet/v1/transactions/${encodeURIComponent(safeWalletType)}`);

    if (params?.page_cursor) {
      // Per Deriv spec, when page_cursor is present, other filters are encoded inside the cursor.
      url.searchParams.set('page_cursor', params.page_cursor);
    } else if (params) {
      if (params.request_id) url.searchParams.set('request_id', params.request_id);
      if (params.transaction_currency) url.searchParams.set('transaction_currency', params.transaction_currency.toUpperCase());
      if (params.start_date_time) url.searchParams.set('start_date_time', params.start_date_time);
      if (params.end_date_time) url.searchParams.set('end_date_time', params.end_date_time);
      const rawPerPage = params.per_page ?? params.limit;
      if (rawPerPage !== undefined && Number.isFinite(rawPerPage)) {
        const clamped = Math.min(1000, Math.max(100, Math.floor(rawPerPage)));
        url.searchParams.set('per_page', clamped.toString());
      }
    }

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: getAuthHeaders(token),
    });

    if (!response.ok) {
      throw await parseRestError(response, 'Failed to fetch wallet transactions');
    }

    return await response.json();
  } catch (error: unknown) {
    if (error instanceof DerivApiError) throw error;
    throw new DerivApiError(error instanceof Error ? error.message : 'Network error fetching wallet transactions');
  }
};

// ============================================================================
// URL Builders
// ============================================================================
export const generateAuthUrl = (params: {
  codeChallenge: string;
  state: string;
  redirectUri?: string;
  action?: 'login' | 'signup';
  scopeOverride?: string;
}) => {
  const finalRedirectUri = params.redirectUri || getRedirectUri();
  const url = new URL('https://auth.deriv.com/oauth2/auth');

  const requestedScope =
    params.action === 'signup'
      ? buildFullPermissionScope(params.scopeOverride || OAUTH_SCOPE)
      : (params.scopeOverride || OAUTH_SCOPE).trim();

  // Strict parameters per https://developers.deriv.com/llms/oauth.md
  const searchParams = new URLSearchParams({
    response_type: 'code',
    client_id: OAUTH_CLIENT_ID,
    redirect_uri: finalRedirectUri,
    scope: requestedScope,
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256',
  });

  if (params.action === 'signup') {
    searchParams.set('prompt', 'registration');

    // Attach exactly ONE Deriv partner attribution param from referral link/env (never overwrite with a Bynex user loginid)
    const partner = getPartnerAttribution();
    if (partner.value) {
      searchParams.set(partner.param, partner.value);
    }

    if (ENV_UTM_SOURCE) {
      searchParams.set('utm_medium', 'affiliate');
      searchParams.set('utm_source', ENV_UTM_SOURCE);
    }

    // Preserve user-to-user Bynex referral code in utm_campaign for analytics while keeping internal 2% commission in localStorage
    const storedRef = typeof window !== 'undefined'
      ? (localStorage.getItem('desi_ref') || localStorage.getItem('referral_code'))
      : null;

    if (storedRef) {
      searchParams.set('utm_campaign', `ref_${storedRef}`);
    } else if (ENV_UTM_CAMPAIGN) {
      searchParams.set('utm_campaign', ENV_UTM_CAMPAIGN);
    }
  }

  url.search = searchParams.toString();
  return url.toString();
};

/**
 * Parses and validates the OAuth callback parameters from window.location.
 */
export const parseOAuthCallback = () => {
  const params = new URLSearchParams(window.location.search);

  const code = params.get('code');
  const state = params.get('state');
  const error = params.get('error');
  const errorDescription = params.get('error_description');

  return {
    code,
    state,
    error,
    errorDescription,
  };
};

// ============================================================================
// Partner & Markup Verification API (requires application_read OAuth scope)
// ============================================================================
export interface MarkupBreakdownRow {
  app_id?: string | number;
  total_app_markup_usd?: number;
  total_volume_usd?: number;
  total_payout_usd?: number;
  total_contract_count?: number;
  total_client_count?: number;
  [key: string]: unknown;
}

export interface MarkupStatisticsData {
  total_app_markup_usd: number;
  total_volume_usd: number;
  total_payout_usd: number;
  total_contract_count: number;
  total_client_count: number;
  breakdown?: MarkupBreakdownRow[];
}

export interface PartnerAnalyticsOverview {
  period: { start_date: string; end_date: string };
  currency: string;
  has_lifetime_referred_client: boolean;
  signups: {
    total: number;
    real_accounts: number;
    first_time_depositors: number;
    first_time_traders: number;
  };
  master_partner: {
    earnings_occurred: number;
    active_subpartners: number;
  };
  activity: {
    paid: number;
    pending: number;
    active_traders: number;
  };
}

export interface ClientTagCheckResult {
  partner_id: number;
  total_checked: number;
  tagged_count: number;
  clients: Array<{
    client_id: string;
    is_tagged: boolean;
  }>;
}

export const getMarkupStatistics = async (
  token: string,
  dateFrom: string,
  dateTo: string
): Promise<MarkupStatisticsData> => {
  const url = new URL(`${API_BASE_URL}/applications/v1/markup-statistics`);
  url.searchParams.set('date_from', dateFrom);
  url.searchParams.set('date_to', dateTo);

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: getAuthHeaders(token),
  });

  if (!response.ok) {
    throw await parseRestError(response, 'Failed to fetch markup statistics');
  }

  const json = await response.json();
  return (json?.data || json) as MarkupStatisticsData;
};

export const getPartnerAnalyticsOverview = async (
  token: string,
  startDate: string,
  endDate: string
): Promise<PartnerAnalyticsOverview> => {
  const url = new URL(`${API_BASE_URL}/partners/analytics/v1/overview`);
  url.searchParams.set('start_date', startDate);
  url.searchParams.set('end_date', endDate);

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: getAuthHeaders(token),
  });

  if (!response.ok) {
    throw await parseRestError(response, 'Failed to fetch partner analytics');
  }

  const json = await response.json();
  return (json?.data || json) as PartnerAnalyticsOverview;
};

export const checkPartnerClientTags = async (
  token: string,
  clientIds: string[]
): Promise<ClientTagCheckResult> => {
  const cleaned = clientIds.map((id) => id.trim()).filter(Boolean).slice(0, 100);
  if (cleaned.length === 0) {
    throw new DerivApiError('Enter at least one client ID to check', 400);
  }

  const response = await fetch(`${API_BASE_URL}/partners/client-tags/check`, {
    method: 'POST',
    headers: getAuthHeaders(token, { includeContentType: true }),
    body: JSON.stringify({ client_ids: cleaned }),
  });

  if (!response.ok) {
    throw await parseRestError(response, 'Failed to verify client tags');
  }

  const json = await response.json();
  return (json?.data || json) as ClientTagCheckResult;
};

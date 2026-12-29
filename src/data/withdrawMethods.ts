export type WithdrawMethodId = 'crypto_usdt_bep20';

export interface WithdrawMethodOption {
  id: WithdrawMethodId;
  label: string;
  shortLabel: string;
  recommended: boolean;
  speedNote: string;
  detailHint: string;
}

export const WITHDRAW_METHODS: WithdrawMethodOption[] = [
  {
    id: 'crypto_usdt_bep20',
    label: 'Crypto USDT (BEP20)',
    shortLabel: 'USDT (BEP20)',
    recommended: true,
    speedNote: 'Fast • BNB Smart Chain (BEP20)',
    detailHint: 'Enter your 0x... BSC (BEP20) USDT wallet address',
  },
];

const METHOD_LABEL_MAP: Record<string, string> = {
  crypto_usdt_bep20: 'Crypto USDT (BEP20)',
  // Legacy labels retained only for historical payout records
  binance_pay: 'Binance Pay (Legacy)',
  upi: 'UPI (Legacy)',
  bank_india: 'Bank Transfer (Legacy)',
  paypal: 'PayPal (Legacy)',
  airtm: 'Airtm (Legacy)',
  deriv_wallet: 'Deriv Wallet',
  crypto: 'Crypto',
  bank: 'Bank Transfer',
  ewallet: 'E-Wallet',
};

export const getWithdrawMethodLabel = (method?: string | null): string => {
  const key = String(method || '').trim().toLowerCase();
  return METHOD_LABEL_MAP[key] || (key ? key.replace(/_/g, ' ').toUpperCase() : 'Unknown');
};

export const isRecommendedWithdrawMethod = (method?: string | null): boolean => {
  const key = String(method || '').trim().toLowerCase();
  return key === 'crypto_usdt_bep20';
};

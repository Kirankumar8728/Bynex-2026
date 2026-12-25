export type WithdrawMethodId =
  | 'binance_pay'
  | 'crypto_usdt_bep20'
  | 'upi'
  | 'paypal'
  | 'bank_india'
  | 'airtm';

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
    id: 'binance_pay',
    label: 'Binance Pay',
    shortLabel: 'Binance Pay',
    recommended: true,
    speedNote: 'Instant • Zero Gas Fee',
    detailHint: 'Enter your Binance Pay ID, UID, or registered Binance email',
  },
  {
    id: 'crypto_usdt_bep20',
    label: 'Crypto USDT (BEP20)',
    shortLabel: 'USDT (BEP20)',
    recommended: true,
    speedNote: 'Fast • Low BSC Network Fee',
    detailHint: 'Enter your 0x... BSC (BEP20) USDT wallet address',
  },
  {
    id: 'upi',
    label: 'UPI',
    shortLabel: 'UPI',
    recommended: true,
    speedNote: 'Instant • India (GPay / PhonePe / Paytm)',
    detailHint: 'Enter your verified UPI ID (e.g. username@okicici)',
  },
  {
    id: 'bank_india',
    label: 'Bank Transfer (India)',
    shortLabel: 'Bank India',
    recommended: false,
    speedNote: 'IMPS / NEFT • 2–24 hrs',
    detailHint: 'Indian Bank Account Number, IFSC Code & Beneficiary Name',
  },
  {
    id: 'paypal',
    label: 'PayPal',
    shortLabel: 'PayPal',
    recommended: false,
    speedNote: 'Global USD • Within 24 hrs',
    detailHint: 'Enter your verified PayPal email address',
  },
  {
    id: 'airtm',
    label: 'Airtm',
    shortLabel: 'Airtm',
    recommended: false,
    speedNote: 'USD Wallet • Fast Settlement',
    detailHint: 'Enter your Airtm registered email or @username',
  },
];

const METHOD_LABEL_MAP: Record<string, string> = {
  binance_pay: 'Binance Pay',
  crypto_usdt_bep20: 'Crypto USDT (BEP20)',
  upi: 'UPI',
  bank_india: 'Bank Transfer (India)',
  paypal: 'PayPal',
  airtm: 'Airtm',
  // Legacy methods for historical records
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
  return key === 'binance_pay' || key === 'crypto_usdt_bep20' || key === 'upi';
};

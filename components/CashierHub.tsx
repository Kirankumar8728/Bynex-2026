import React, { useState, useEffect, useMemo } from 'react';
import { 
  CreditCard, 
  Coins, 
  Building2, 
  Users, 
  ArrowUpRight, 
  ArrowDownRight, 
  ExternalLink, 
  AlertCircle, 
  CheckCircle2, 
  RefreshCw, 
  Wallet, 
  Zap,
  History,
  Search,
  ArrowRightLeft,
  FileText,
  Mail,
  KeyRound,
  ShieldCheck,
  X
} from 'lucide-react';
import { DerivAccount, StatementTransaction } from '../types';
import { getCurrencyConfig } from '../constants';
import { useDeriv } from '../hooks/useDeriv';
import { validateSafeHttpsUrl, PaymentAgent, hasPaymentScopeConfigured, DEFAULT_CASHIER_LINKS } from '../src/services/derivApiService';
import { DerivWalletsView } from './DerivWalletsView';

interface CashierHubProps {
  account: DerivAccount | null;
  send: (payload: Record<string, unknown>) => void;
  onNavigateToP2P: () => void;
  setCustomAlert?: (msg: string) => void;
}

const COUNTRY_OPTIONS = [
  { code: 'id', name: 'Indonesia' },
  { code: 'in', name: 'India' },
  { code: 'ke', name: 'Kenya' },
  { code: 'ng', name: 'Nigeria' },
  { code: 'za', name: 'South Africa' },
  { code: 'br', name: 'Brazil' },
  { code: 'my', name: 'Malaysia' },
  { code: 'pk', name: 'Pakistan' },
  { code: 'zw', name: 'Zimbabwe' },
  { code: 'gb', name: 'United Kingdom' },
];

const openExternalLink = (rawUrl: string) => {
  const safeUrl = validateSafeHttpsUrl(rawUrl);
  if (!safeUrl) return;
  const link = document.createElement('a');
  link.href = safeUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

export const CashierHub: React.FC<CashierHubProps> = ({
  account,
  onNavigateToP2P,
  setCustomAlert
}) => {
  const { 
    availableAccounts, 
    switchAccount, 
    createNewRealAccount, 
    refreshAccounts,
    statementTransactions,
    fetchStatement,
    walletsError,
    cashierState,
    verifyEmailState,
    paymentAgents,
    isPaymentAgentsLoading,
    paymentAgentsError,
    transferAccounts,
    isTransferLoading,
    transferStatus,
    authorizePaymentScope,
    requestCashierLink,
    clearCashierState,
    sendVerifyEmail,
    fetchPaymentAgents,
    fetchTransferAccounts,
    executeInternalTransfer,
    executePaymentAgentWithdraw,
    clearTransferStatus,
    cashierLinks
  } = useDeriv();

  const [activeTab, setActiveTab] = useState<'deposit' | 'withdraw' | 'transfers' | 'wallets' | 'transactions'>('deposit');
  const [isCreatingAccount, setIsCreatingAccount] = useState<boolean>(false);
  const [txFilter, setTxFilter] = useState<'all' | 'deposit' | 'withdrawal' | 'trade'>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isRefreshingTx, setIsRefreshingTx] = useState<boolean>(false);

  // Gateway & Withdrawal states
  const [selectedGatewayUrl, setSelectedGatewayUrl] = useState<string | null>(null);
  const [showWithdrawVerifyPanel, setShowWithdrawVerifyPanel] = useState<boolean>(false);
  const [verifyEmailInput, setVerifyEmailInput] = useState<string>(account?.email || '');
  const [verificationCode, setVerificationCode] = useState<string>('');

  // Payment Agents Panel states
  const [showPaymentAgentsPanel, setShowPaymentAgentsPanel] = useState<boolean>(false);
  const [agentCountry, setAgentCountry] = useState<string>('id');
  const [agentCurrency, setAgentCurrency] = useState<string>(account?.currency || 'USD');
  const [selectedAgentForWithdraw, setSelectedAgentForWithdraw] = useState<PaymentAgent | null>(null);
  const [paAmount, setPaAmount] = useState<string>('10');
  const [paVerificationCode, setPaVerificationCode] = useState<string>('');
  const [paDescription, setPaDescription] = useState<string>('');

  // Transfers Tab states
  const [fromAccount, setFromAccount] = useState<string>('');
  const [toAccount, setToAccount] = useState<string>('');
  const [transferAmount, setTransferAmount] = useState<string>('10');
  const [transferCurrency, setTransferCurrency] = useState<string>(account?.currency || 'USD');

  const realAccounts = useMemo(() => availableAccounts.filter(a => !a.is_virtual), [availableAccounts]);
  const realAccount = realAccounts[0];
  const currencyCfg = useMemo(() => getCurrencyConfig(account?.currency || 'USD'), [account?.currency]);

  useEffect(() => {
    if (account?.email && !verifyEmailInput) {
      setVerifyEmailInput(account.email);
    }
    if (account?.currency) {
      setAgentCurrency(account.currency);
      setTransferCurrency(account.currency);
    }
  }, [account?.email, account?.currency, verifyEmailInput]);

  useEffect(() => {
    if (account?.loginid) {
      setIsRefreshingTx(true);
      fetchStatement(100);
      const timer = setTimeout(() => setIsRefreshingTx(false), 800);
      return () => clearTimeout(timer);
    }
  }, [account?.loginid, fetchStatement]);

  useEffect(() => {
    if (activeTab === 'transactions' && account?.loginid) {
      setIsRefreshingTx(true);
      fetchStatement(100);
      const timer = setTimeout(() => setIsRefreshingTx(false), 800);
      return () => clearTimeout(timer);
    }
    if (activeTab === 'transfers' && account?.loginid) {
      fetchTransferAccounts();
    }
  }, [activeTab, account?.loginid, fetchStatement, fetchTransferAccounts]);

  const transferAccountOptions = useMemo(() => {
    if (transferAccounts.length > 0) return transferAccounts;
    return availableAccounts.map(a => ({
      loginid: a.loginid,
      currency: a.currency,
      balance: a.balance,
      account_type: a.is_virtual ? 'demo' : 'real',
    }));
  }, [transferAccounts, availableAccounts]);

  useEffect(() => {
    if (transferAccountOptions.length > 0 && !fromAccount) {
      setFromAccount(account?.loginid || transferAccountOptions[0].loginid);
    }
    if (transferAccountOptions.length > 1 && !toAccount) {
      const other = transferAccountOptions.find(a => a.loginid !== (fromAccount || account?.loginid));
      if (other) setToAccount(other.loginid);
    }
  }, [transferAccountOptions, account?.loginid, fromAccount, toAccount]);

  const handleRefreshTransactions = () => {
    setIsRefreshingTx(true);
    fetchStatement(100);
    setTimeout(() => setIsRefreshingTx(false), 800);
  };

  const handleCreateRealAccount = async () => {
    setIsCreatingAccount(true);
    try {
      await createNewRealAccount('USD');
      if (setCustomAlert) setCustomAlert('Real USD account successfully created and activated!');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Complete Real Account setup in the Deriv dashboard tab';
      openExternalLink('https://home.deriv.com/dashboard');
      if (setCustomAlert) {
        setCustomAlert(`${msg}, then return and tap Sync Accounts.`);
      }
    } finally {
      setIsCreatingAccount(false);
    }
  };

  const ensureRealAccount = () => {
    if (account?.is_virtual && realAccount) {
      switchAccount(realAccount.loginid);
      if (setCustomAlert) {
        setCustomAlert(`Switched to Real Account (${realAccount.loginid}) for Cashier operation.`);
      }
    }
  };

  const handleGatewayAction = (boxId: string, fallbackUrl: string) => {
    ensureRealAccount();
    clearCashierState();
    clearTransferStatus();

    if (boxId === 'p2p_buy' || boxId === 'p2p_sell') {
      onNavigateToP2P();
      return;
    }

    if (boxId === 'payment_agent_deposit' || boxId === 'payment_agent_withdraw') {
      setShowWithdrawVerifyPanel(false);
      setShowPaymentAgentsPanel(true);
      fetchPaymentAgents({ country: agentCountry, currency: agentCurrency || account?.currency || 'USD' });
      return;
    }

    setSelectedGatewayUrl(fallbackUrl);
    if (activeTab === 'deposit') {
      setShowPaymentAgentsPanel(false);
      setShowWithdrawVerifyPanel(false);
      requestCashierLink('deposit');
    } else if (activeTab === 'withdraw') {
      setShowPaymentAgentsPanel(false);
      setShowWithdrawVerifyPanel(true);
    }
  };

  const activeCurrency = account?.currency || 'USD';

  const depositBoxes = [
    {
      id: 'deposit_usd',
      title: `Deposit ${activeCurrency}`,
      tag: 'Cards, Bank Wire & E-Wallets',
      description: 'Open official Deriv USD & multi-method cashier for Visa, Mastercard, Skrill, Neteller, or bank transfers.',
      url: validateSafeHttpsUrl(cashierLinks.depositUsdUrl) || DEFAULT_CASHIER_LINKS.depositUsdUrl,
      redirectDirect: true,
      icon: CreditCard,
      textColor: 'text-emerald-400',
      badge: 'DIRECT REDIRECT',
      gradient: 'from-emerald-950/80 via-[#141922] to-emerald-900/40 border-emerald-500/40 hover:border-emerald-500/80'
    },
    {
      id: 'p2p_buy',
      title: 'P2P Exchange',
      tag: 'Peer-to-Peer Market',
      description: 'Buy funds directly from local verified traders using UPI, Bank Transfer, M-Pesa, or GPay on Deriv P2P.',
      url: validateSafeHttpsUrl(cashierLinks.depositP2pUrl) || DEFAULT_CASHIER_LINKS.depositP2pUrl,
      redirectDirect: true,
      icon: Users,
      textColor: 'text-cyan-400',
      badge: '0% FEE',
      gradient: 'from-cyan-950/80 via-[#141922] to-blue-900/40 border-cyan-500/40 hover:border-cyan-500/80'
    },
    {
      id: 'deposit_crypto',
      title: 'Deposit Crypto',
      tag: 'Blockchain Transfers',
      description: 'Deposit cryptocurrency directly: USDT (TRC20/ERC20), BTC, ETH, LTC, BUSD or USDC.',
      url: validateSafeHttpsUrl(cashierLinks.depositCryptoUrl) || DEFAULT_CASHIER_LINKS.depositCryptoUrl,
      redirectDirect: true,
      icon: Coins,
      textColor: 'text-amber-400',
      badge: 'INSTANT',
      gradient: 'from-amber-950/80 via-[#141922] to-orange-900/40 border-amber-500/40 hover:border-amber-500/80'
    },
    {
      id: 'payment_agent_deposit',
      title: 'Payment Agent',
      tag: 'Authorized Local Agents',
      description: 'Browse certified Deriv payment agents operating in your country and local currency.',
      url: 'https://home.deriv.com/dashboard/deposit/payment-agent?from=portfolio',
      redirectDirect: false,
      icon: Building2,
      textColor: 'text-purple-400',
      badge: 'LIVE DIRECTORY',
      gradient: 'from-purple-950/80 via-[#141922] to-indigo-900/40 border-purple-500/40 hover:border-purple-500/80'
    }
  ];

  const withdrawBoxes = [
    {
      id: 'withdraw_usd',
      title: `Withdraw ${activeCurrency}`,
      tag: 'Verified Payout Portal',
      description: 'Open official Deriv Withdrawal Cashier to withdraw funds to your bank account, card, or e-wallet.',
      url: validateSafeHttpsUrl(cashierLinks.withdrawUsdUrl) || DEFAULT_CASHIER_LINKS.withdrawUsdUrl,
      redirectDirect: true,
      icon: ArrowUpRight,
      textColor: 'text-rose-400',
      badge: 'DIRECT REDIRECT',
      gradient: 'from-rose-950/80 via-[#141922] to-red-900/40 border-rose-500/40 hover:border-rose-500/80'
    },
    {
      id: 'p2p_sell',
      title: 'P2P Cash Out',
      tag: 'Sell to Local Buyers',
      description: 'Sell your balance to local buyers on Deriv P2P and receive payment straight into your bank or UPI.',
      url: validateSafeHttpsUrl(cashierLinks.withdrawP2pUrl) || DEFAULT_CASHIER_LINKS.withdrawP2pUrl,
      redirectDirect: true,
      icon: Users,
      textColor: 'text-cyan-400',
      badge: 'HIGH RATES',
      gradient: 'from-cyan-950/80 via-[#141922] to-blue-900/40 border-cyan-500/40 hover:border-cyan-500/80'
    },
    {
      id: 'withdraw_crypto',
      title: 'Withdraw Crypto',
      tag: 'Blockchain Withdrawal',
      description: 'Open official Deriv Crypto Withdrawal portal to send crypto funds directly to your personal wallet.',
      url: validateSafeHttpsUrl(cashierLinks.withdrawCryptoUrl) || DEFAULT_CASHIER_LINKS.withdrawCryptoUrl,
      redirectDirect: true,
      icon: Coins,
      textColor: 'text-amber-400',
      badge: 'SECURE',
      gradient: 'from-amber-950/80 via-[#141922] to-orange-900/40 border-amber-500/40 hover:border-amber-500/80'
    },
    {
      id: 'payment_agent_withdraw',
      title: 'Payment Agent',
      tag: 'Direct Cash Out',
      description: 'Select an authorized payment agent and submit a verified in-app withdrawal in local currency.',
      url: 'https://home.deriv.com/dashboard/withdraw/payment-agent?from=portfolio',
      redirectDirect: false,
      icon: Building2,
      textColor: 'text-purple-400',
      badge: 'LOCAL CASH',
      gradient: 'from-purple-950/80 via-[#141922] to-indigo-900/40 border-purple-500/40 hover:border-purple-500/80'
    }
  ];

  const displayTransactions = useMemo(() => {
    if (!account) return [];
    const sourceList: StatementTransaction[] = statementTransactions || [];

    return sourceList.filter(tx => {
      const actionType = (tx.action_type || '').toLowerCase();
      const isDep = actionType.includes('deposit') || actionType === 'topup' || (actionType === 'transfer' && tx.amount > 0);
      const isWith = actionType.includes('withdrawal') || actionType.includes('withdraw') || (actionType === 'transfer' && tx.amount < 0);
      const isTrade = actionType === 'buy' || actionType === 'sell';

      if (txFilter === 'deposit' && !isDep) return false;
      if (txFilter === 'withdrawal' && !isWith) return false;
      if (txFilter === 'trade' && !isTrade) return false;

      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const nameMatch = (tx.display_name || '').toLowerCase().includes(term);
        const codeMatch = (tx.longcode || '').toLowerCase().includes(term);
        const typeMatch = actionType.includes(term);
        const idMatch = String(tx.transaction_id).includes(term);
        return nameMatch || codeMatch || typeMatch || idMatch;
      }

      return true;
    });
  }, [statementTransactions, account, txFilter, searchTerm]);

  const currentBoxes = activeTab === 'deposit' ? depositBoxes : withdrawBoxes;
  const needsPaymentAuth = !hasPaymentScopeConfigured() || Boolean(walletsError && walletsError.toLowerCase().includes('payment'));

  return (
    <div className="w-full max-w-7xl mx-auto p-2 sm:p-4 space-y-5 text-white animate-in fade-in duration-300">
      
      {/* HEADER BAR & ACCOUNT BALANCE */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-[#141922]/90 border border-white/10 p-4 sm:p-5 rounded-2xl shadow-xl backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-md">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black uppercase tracking-wider text-white flex items-center gap-2">
              Deriv Cashier & Payments
            </h2>
            <p className="text-xs text-gray-400">
              Authenticated Cashier, Payment Agents, Internal Transfers & Ledger
            </p>
          </div>
        </div>

        {/* Balance Badge */}
        <div className="flex items-center gap-3 bg-black/50 border border-white/10 px-4 py-2 rounded-xl w-full sm:w-auto justify-between sm:justify-end shadow-inner">
          <div>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
              <span>Account ID:</span>
              <span className="text-white font-mono font-bold">{account?.loginid || 'Guest'}</span>
            </p>
            <p className={`text-base font-black leading-tight tabular-nums ${account?.is_virtual ? 'text-amber-400' : 'text-emerald-400'}`}>
              {activeCurrency} {account ? Number(account.balance || 0).toFixed(currencyCfg.decimals) : '0.00'}
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
            account?.is_virtual ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
          }`}>
            {account?.is_virtual ? 'DEMO' : 'REAL'}
          </span>
        </div>
      </div>

      {/* OPTIONAL PAYMENT OAUTH SCOPE AUTHORIZATION BANNER */}
      {account && needsPaymentAuth && (
        <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <KeyRound className="w-5 h-5 text-cyan-400 shrink-0" />
            <div>
              <p className="text-xs font-bold text-white">Enable Direct Deriv Payment Scope</p>
              <p className="text-[11px] text-cyan-200/80 mt-0.5">
                Grant the <span className="font-mono font-bold text-white">payment</span> OAuth scope to unlock in-app Cashier sessions, Wallets, and direct transfers.
              </p>
            </div>
          </div>
          <button
            onClick={authorizePaymentScope}
            className="px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-black font-extrabold text-xs rounded-xl transition-all flex items-center gap-1.5 shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Authorize Payment Scope</span>
          </button>
        </div>
      )}

      {/* REAL ACCOUNT DEMO NOTICE & SWITCH / CREATE OPTION */}
      {account?.is_virtual && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-300 shadow-lg">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-white flex items-center gap-2">
                Currently on Demo Account ({account.loginid})
              </p>
              <p className="text-[11px] text-amber-300/80 mt-0.5">
                Deriv Cashier deposits and withdrawals operate on Real accounts.
                {realAccount ? (
                  <> Real account <span className="font-mono font-bold text-white">{realAccount.loginid}</span> is available.</>
                ) : (
                  <> No Real account connected yet.</>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
            {realAccount ? (
              <button
                onClick={() => switchAccount(realAccount.loginid)}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-black font-extrabold text-xs rounded-xl shadow-lg shadow-emerald-500/20 transition-all flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                Switch to Real Account ({realAccount.loginid})
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handleCreateRealAccount}
                  disabled={isCreatingAccount}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-black font-extrabold text-xs rounded-xl shadow-lg shadow-emerald-500/20 transition-all flex items-center gap-1.5"
                >
                  {isCreatingAccount ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Wallet className="w-4 h-4" />}
                  Add Real Account (USD)
                </button>
                <a
                  href="https://home.deriv.com/dashboard"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs rounded-xl border border-white/20 transition-all flex items-center gap-1.5"
                  title="Open Deriv Dashboard"
                >
                  <span>Portal</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  onClick={async () => {
                    await refreshAccounts();
                    if (setCustomAlert) setCustomAlert('Synced Deriv accounts list.');
                  }}
                  className="px-3 py-2 bg-white/5 hover:bg-white/15 text-emerald-300 font-semibold text-xs rounded-xl border border-emerald-500/20 transition-all flex items-center gap-1.5"
                  title="Sync Accounts after Real Account creation"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sync</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOP NAVIGATION TABS */}
      <div className="bg-[#141922] p-1.5 rounded-2xl border border-white/10 grid grid-cols-2 sm:grid-cols-5 gap-1.5 shadow-lg">
        <button
          onClick={() => setActiveTab('deposit')}
          className={`py-2.5 px-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
            activeTab === 'deposit'
              ? 'bg-emerald-500 text-black shadow-lg shadow-emerald-500/20'
              : 'text-gray-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <ArrowDownRight className="w-4 h-4" />
          <span>Deposit</span>
        </button>

        <button
          onClick={() => setActiveTab('withdraw')}
          className={`py-2.5 px-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
            activeTab === 'withdraw'
              ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/20'
              : 'text-gray-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <ArrowUpRight className="w-4 h-4" />
          <span>Withdraw</span>
        </button>

        <button
          onClick={() => setActiveTab('transfers')}
          className={`py-2.5 px-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
            activeTab === 'transfers'
              ? 'bg-violet-500 text-white shadow-lg shadow-violet-500/20'
              : 'text-gray-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <ArrowRightLeft className="w-4 h-4" />
          <span>Transfers</span>
        </button>

        <button
          onClick={() => setActiveTab('wallets')}
          className={`py-2.5 px-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
            activeTab === 'wallets'
              ? 'bg-amber-500 text-black shadow-lg shadow-amber-500/20'
              : 'text-gray-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Wallet className="w-4 h-4" />
          <span>Wallets</span>
        </button>

        <button
          onClick={() => setActiveTab('transactions')}
          className={`col-span-2 sm:col-span-1 py-2.5 px-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
            activeTab === 'transactions'
              ? 'bg-cyan-500 text-black shadow-lg shadow-cyan-500/20'
              : 'text-gray-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Ledger</span>
        </button>
      </div>

      {/* 4 BOXES GRID FOR DEPOSIT / WITHDRAW */}
      {(activeTab === 'deposit' || activeTab === 'withdraw') && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
            {currentBoxes.map((box) => {
              const BoxIcon = box.icon;
              const cardClassName = `bg-gradient-to-b ${box.gradient} border rounded-2xl p-5 shadow-xl hover:shadow-2xl transition-all cursor-pointer group flex flex-col justify-between relative overflow-hidden hover:scale-[1.01] active:scale-[0.99]`;
              const cardBody = (
                <>
                  <div className="absolute top-0 right-0 w-24 h-24 bg-white/5 rounded-full blur-xl pointer-events-none group-hover:bg-white/10 transition-all" />

                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-12 h-12 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                        <BoxIcon className={`w-6 h-6 ${box.textColor}`} />
                      </div>
                      <span className="px-2.5 py-1 bg-black/50 border border-white/10 text-white rounded-lg text-[10px] font-black uppercase tracking-wider shadow-sm">
                        {box.badge}
                      </span>
                    </div>

                    <h3 className="text-base font-black text-white uppercase tracking-wider flex items-center gap-2 group-hover:text-emerald-300 transition-colors">
                      {box.title}
                    </h3>
                    <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wide mt-0.5">
                      {box.tag}
                    </p>

                    <p className="text-xs text-gray-300/90 mt-2.5 leading-relaxed">
                      {box.description}
                    </p>
                  </div>

                  <div className="mt-5 pt-3 border-t border-white/10 flex items-center justify-between text-xs font-bold text-white/90 group-hover:text-white">
                    <span className="flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-amber-400" />
                      <span>Open Gateway</span>
                    </span>
                    <ExternalLink className="w-4 h-4 opacity-75 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                  </div>
                </>
              );

              if (box.redirectDirect) {
                return (
                  <a
                    key={box.id}
                    href={box.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => ensureRealAccount()}
                    className={cardClassName}
                  >
                    {cardBody}
                  </a>
                );
              }

              return (
                <div
                  key={box.id}
                  onClick={() => handleGatewayAction(box.id, box.url)}
                  className={cardClassName}
                >
                  {cardBody}
                </div>
              );
            })}
          </div>

          {/* LIVE AUTHENTICATED CASHIER SESSION BOX */}
          {(cashierState.loading || cashierState.url || cashierState.error) && (
            <div className="bg-[#141922] border border-emerald-500/30 rounded-2xl p-4 sm:p-5 space-y-3 shadow-xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <h4 className="text-sm font-black uppercase tracking-wider text-white">
                    {cashierState.action === 'withdraw' ? 'Authenticated Withdrawal Cashier' : 'Authenticated Deposit Cashier'}
                  </h4>
                </div>
                <button
                  onClick={clearCashierState}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white"
                  title="Close Cashier Panel"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {cashierState.loading && (
                <div className="flex items-center gap-3 text-xs text-gray-300 py-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                  <span>Requesting encrypted Deriv Cashier URL via WebSocket...</span>
                </div>
              )}

              {cashierState.error && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
                  <p className="text-xs text-amber-200">{cashierState.error}</p>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      onClick={authorizePaymentScope}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded-lg"
                    >
                      Authorize Payment Scope
                    </button>
                    {selectedGatewayUrl && validateSafeHttpsUrl(selectedGatewayUrl) && (
                      <a
                        href={validateSafeHttpsUrl(selectedGatewayUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs rounded-lg flex items-center gap-1"
                      >
                        <span>Deriv Portal</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {cashierState.url && (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
                    <div>
                      <p className="text-xs font-bold text-emerald-300">Authenticated Deriv Cashier session ready</p>
                      <p className="text-[11px] text-gray-300 mt-0.5">
                        Launch the secure HTTPS Cashier session in a new tab to complete your {cashierState.action}.
                      </p>
                    </div>
                    <a
                      href={cashierState.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs rounded-xl flex items-center justify-center gap-1.5 shrink-0 shadow-lg shadow-emerald-500/20"
                    >
                      <span>Launch Deriv Cashier</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TWO-STEP EMAIL VERIFIED WITHDRAWAL PANEL */}
          {showWithdrawVerifyPanel && (
            <div className="bg-[#141922] border border-rose-500/30 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mail className="w-5 h-5 text-rose-400" />
                  <h4 className="text-sm font-black uppercase tracking-wider text-white">
                    Email Verification for Withdrawal
                  </h4>
                </div>
                <button
                  onClick={() => setShowWithdrawVerifyPanel(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-black/40 border border-white/10 rounded-xl p-4 space-y-3">
                  <span className="text-[10px] font-black uppercase tracking-widest text-rose-400">Step 1: Send Verification Code</span>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      value={verifyEmailInput}
                      onChange={(e) => setVerifyEmailInput(e.target.value)}
                      placeholder="your.email@example.com"
                      className="flex-1 bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500"
                    />
                    <button
                      type="button"
                      onClick={() => sendVerifyEmail('payment_withdraw', verifyEmailInput)}
                      disabled={verifyEmailState.loading}
                      className="px-4 py-2 bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white font-bold text-xs rounded-xl shrink-0"
                    >
                      {verifyEmailState.loading ? 'Sending...' : 'Send Code'}
                    </button>
                  </div>
                  {verifyEmailState.message && (
                    <p className="text-[11px] text-emerald-400 font-semibold">{verifyEmailState.message}</p>
                  )}
                  {verifyEmailState.error && (
                    <p className="text-[11px] text-amber-300 font-semibold">{verifyEmailState.error}</p>
                  )}
                </div>

                <div className="bg-black/40 border border-white/10 rounded-xl p-4 space-y-3">
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">Step 2: Launch Verified Cashier</span>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value)}
                      placeholder="Paste email verification code..."
                      className="flex-1 bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => requestCashierLink('withdraw', verificationCode)}
                      disabled={cashierState.loading || !verificationCode.trim()}
                      className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-extrabold text-xs rounded-xl shrink-0"
                    >
                      {cashierState.loading ? 'Generating...' : 'Open Withdrawal'}
                    </button>
                  </div>
                  {selectedGatewayUrl && validateSafeHttpsUrl(selectedGatewayUrl) && (
                    <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1">
                      <span>Prefer Deriv Dashboard?</span>
                      <a
                        href={validateSafeHttpsUrl(selectedGatewayUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-1"
                      >
                        <span>Open Portal</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* LIVE PAYMENT AGENTS DIRECTORY & WITHDRAWAL PANEL */}
          {showPaymentAgentsPanel && (
            <div className="bg-[#141922] border border-purple-500/30 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-purple-400" />
                  <div>
                    <h4 className="text-sm font-black uppercase tracking-wider text-white">
                      Authorized Deriv Payment Agents
                    </h4>
                    <p className="text-[11px] text-gray-400">
                      Live directory via Deriv Payment Agents API
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={agentCountry}
                    onChange={(e) => setAgentCountry(e.target.value)}
                    className="bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-purple-500"
                  >
                    {COUNTRY_OPTIONS.map(c => (
                      <option key={c.code} value={c.code}>{c.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={agentCurrency}
                    onChange={(e) => setAgentCurrency(e.target.value.toUpperCase())}
                    maxLength={8}
                    placeholder="USD"
                    className="w-20 bg-[#0b0e14] border border-white/10 rounded-xl px-2.5 py-1.5 text-xs font-mono uppercase text-white focus:outline-none focus:border-purple-500"
                  />
                  <button
                    type="button"
                    onClick={() => fetchPaymentAgents({ country: agentCountry, currency: agentCurrency })}
                    disabled={isPaymentAgentsLoading}
                    className="px-3.5 py-1.5 bg-purple-500 hover:bg-purple-400 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isPaymentAgentsLoading ? 'animate-spin' : ''}`} />
                    <span>Find Agents</span>
                  </button>
                  <button
                    onClick={() => setShowPaymentAgentsPanel(false)}
                    className="p-1.5 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {paymentAgentsError && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200 flex items-center justify-between gap-3">
                  <span>{paymentAgentsError}</span>
                  <a
                    href="https://home.deriv.com/dashboard/deposit/payment-agent?from=portfolio"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-purple-500 text-white font-bold rounded-lg shrink-0 flex items-center gap-1"
                  >
                    <span>Portal</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {isPaymentAgentsLoading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-gray-400">
                  <RefreshCw className="w-4 h-4 animate-spin text-purple-400" />
                  <span>Loading authorized payment agents...</span>
                </div>
              ) : paymentAgents.length === 0 ? (
                <p className="text-xs text-gray-400 py-4 text-center">
                  No payment agents returned for this country/currency filter. Try another country or open the Deriv Payment Agent portal.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-96 overflow-y-auto no-scrollbar pr-1">
                  {paymentAgents.map((agent) => {
                    const firstRawUrl = Array.isArray(agent.urls) && agent.urls[0]
                      ? (typeof agent.urls[0] === 'string' ? agent.urls[0] : agent.urls[0].url)
                      : undefined;
                    const safeAgentUrl = validateSafeHttpsUrl(firstRawUrl);
                    const methods = Array.isArray(agent.supported_payment_methods)
                      ? agent.supported_payment_methods
                          .map(m => typeof m === 'string' ? m : m?.payment_method)
                          .filter(Boolean)
                          .slice(0, 4)
                      : [];

                    return (
                      <div key={agent.paymentagent_loginid} className="bg-[#0b0e14] border border-white/10 rounded-xl p-4 space-y-2.5 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h5 className="text-sm font-bold text-white">{agent.name}</h5>
                              <p className="text-[10px] font-mono text-purple-300">{agent.paymentagent_loginid} • {agent.currencies}</p>
                            </div>
                            <span className="text-[10px] font-mono bg-white/5 border border-white/10 px-2 py-0.5 rounded-lg text-gray-300">
                              Fee: {agent.deposit_commission ?? 0}% / {agent.withdrawal_commission ?? 0}%
                            </span>
                          </div>
                          {agent.summary && (
                            <p className="text-[11px] text-gray-400 mt-1.5 line-clamp-2">{agent.summary}</p>
                          )}
                          {methods.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-2">
                              {methods.map((method, i) => (
                                <span key={i} className="text-[9px] px-2 py-0.5 rounded bg-purple-500/10 border border-purple-500/20 text-purple-300 font-semibold">
                                  {method}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
                          <span className="text-[10px] font-mono text-gray-500">
                            Limits: {agent.min_withdrawal ?? '—'} – {agent.max_withdrawal ?? '—'}
                          </span>
                          <div className="flex items-center gap-2">
                            {safeAgentUrl && (
                              <a
                                href={safeAgentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 bg-white/5 hover:bg-white/10 text-gray-200 text-[10px] font-bold rounded-lg flex items-center gap-1"
                              >
                                <span>Contact</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAgentForWithdraw(agent);
                                clearTransferStatus();
                              }}
                              className="px-3 py-1 bg-purple-500 hover:bg-purple-400 text-white text-[10px] font-black uppercase rounded-lg"
                            >
                              Withdraw
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {selectedAgentForWithdraw && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const amt = parseFloat(paAmount);
                    if (!Number.isFinite(amt) || amt <= 0 || !paVerificationCode.trim()) {
                      if (setCustomAlert) setCustomAlert('Provide a valid amount and email verification code.');
                      return;
                    }
                    executePaymentAgentWithdraw({
                      paymentagentLoginid: selectedAgentForWithdraw.paymentagent_loginid,
                      currency: agentCurrency || activeCurrency,
                      amount: amt,
                      verificationCode: paVerificationCode,
                      description: paDescription || undefined,
                    });
                  }}
                  className="bg-black/40 border border-purple-500/30 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-300">
                      Withdraw via {selectedAgentForWithdraw.name} ({selectedAgentForWithdraw.paymentagent_loginid})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedAgentForWithdraw(null)}
                      className="text-xs text-gray-400 hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={paAmount}
                      onChange={(e) => setPaAmount(e.target.value)}
                      placeholder="Amount"
                      className="bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white"
                    />
                    <div className="flex gap-1.5 sm:col-span-2">
                      <input
                        type="text"
                        value={paVerificationCode}
                        onChange={(e) => setPaVerificationCode(e.target.value)}
                        placeholder="Verification code from email..."
                        className="flex-1 bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white"
                      />
                      <button
                        type="button"
                        onClick={() => sendVerifyEmail('paymentagent_withdraw', verifyEmailInput)}
                        className="px-3 py-2 bg-white/10 hover:bg-white/20 text-xs font-bold rounded-xl shrink-0"
                      >
                        Email Code
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={isTransferLoading}
                      className="px-4 py-2 bg-purple-500 hover:bg-purple-400 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl"
                    >
                      {isTransferLoading ? 'Submitting...' : 'Submit Payout'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={paDescription}
                    onChange={(e) => setPaDescription(e.target.value)}
                    placeholder="Optional payout note (bank/payment details)..."
                    className="w-full bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  {verifyEmailState.message && (
                    <p className="text-[11px] text-emerald-400">{verifyEmailState.message}</p>
                  )}
                  {transferStatus && (
                    <p className={`text-xs font-semibold ${transferStatus.success ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {transferStatus.message}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* INTERNAL TRANSFERS TAB */}
      {activeTab === 'transfers' && (
        <div className="bg-[#141922] border border-white/10 rounded-2xl p-4 sm:p-6 shadow-2xl space-y-5 animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-violet-400" />
                <span>Transfer Between Deriv Accounts</span>
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Instant internal funds transfer between your connected Deriv Real accounts
              </p>
            </div>
            <button
              type="button"
              onClick={fetchTransferAccounts}
              disabled={isTransferLoading}
              className="px-3.5 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTransferLoading ? 'animate-spin text-violet-400' : ''}`} />
              <span>Sync Transferable Accounts</span>
            </button>
          </div>

          {transferAccountOptions.length < 2 ? (
            <div className="bg-black/30 border border-white/10 rounded-2xl p-6 text-center space-y-3">
              <ArrowRightLeft className="w-8 h-8 text-violet-400 mx-auto opacity-80" />
              <p className="text-sm font-bold text-white">Multiple Accounts Needed for Internal Transfers</p>
              <p className="text-xs text-gray-400 max-w-md mx-auto">
                Add another currency or trading account in your Deriv profile to move funds between accounts instantly.
              </p>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const amt = parseFloat(transferAmount);
                if (!fromAccount || !toAccount || fromAccount === toAccount || !Number.isFinite(amt) || amt <= 0) {
                  if (setCustomAlert) setCustomAlert('Select two different accounts and a positive amount.');
                  return;
                }
                executeInternalTransfer({
                  accountFrom: fromAccount,
                  accountTo: toAccount,
                  currency: transferCurrency,
                  amount: amt,
                });
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 block mb-1.5">From Account</label>
                <select
                  value={fromAccount}
                  onChange={(e) => setFromAccount(e.target.value)}
                  className="w-full bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-violet-500"
                >
                  {transferAccountOptions.map(acc => (
                    <option key={acc.loginid} value={acc.loginid}>
                      {acc.loginid} ({acc.currency})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 block mb-1.5">To Account</label>
                <select
                  value={toAccount}
                  onChange={(e) => setToAccount(e.target.value)}
                  className="w-full bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-violet-500"
                >
                  {transferAccountOptions.map(acc => (
                    <option key={acc.loginid} value={acc.loginid}>
                      {acc.loginid} ({acc.currency})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 block mb-1.5">Currency</label>
                <input
                  type="text"
                  value={transferCurrency}
                  onChange={(e) => setTransferCurrency(e.target.value.toUpperCase())}
                  maxLength={8}
                  className="w-full bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-2.5 text-xs font-mono uppercase text-white focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-gray-400 block mb-1.5">Amount</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    className="flex-1 bg-[#0b0e14] border border-white/10 rounded-xl px-3 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-violet-500"
                  />
                  <button
                    type="submit"
                    disabled={isTransferLoading}
                    className="px-4 py-2.5 bg-violet-500 hover:bg-violet-400 disabled:opacity-50 text-white font-black text-xs rounded-xl shrink-0"
                  >
                    {isTransferLoading ? 'Sending...' : 'Transfer'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {transferStatus && (
            <div className={`px-4 py-3 rounded-xl border text-xs font-semibold ${
              transferStatus.success
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}>
              {transferStatus.message}
            </div>
          )}
        </div>
      )}

      {/* WALLETS TAB VIEW */}
      {activeTab === 'wallets' && (
        <div className="bg-[#141922] border border-white/10 rounded-2xl p-4 sm:p-6 shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-300">
          <DerivWalletsView setCustomAlert={setCustomAlert} />
        </div>
      )}

      {/* ALL TRANSACTIONS TAB VIEW */}
      {activeTab === 'transactions' && (
        <div className="bg-[#141922] border border-white/10 rounded-2xl p-4 sm:p-6 shadow-2xl space-y-5 animate-in fade-in slide-in-from-bottom-2 duration-300">
          
          {/* HEADER & CONTROLS */}
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-white/10 pb-5">
            <div>
              <h3 className="text-lg font-black text-white uppercase tracking-wider flex items-center gap-2">
                <History className="w-5 h-5 text-cyan-400" />
                <span>Whole Transactions Ledger</span>
              </h3>
              <p className="text-xs text-gray-400 mt-0.5">
                Complete history of account deposits, withdrawals, P2P exchanges, and contract settlements
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              {/* Search input */}
              <div className="relative flex-1 sm:w-64 min-w-[200px]">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search ref ID or method..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-black/50 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500 transition-all"
                />
              </div>

              {/* Filter tabs */}
              <div className="bg-black/40 border border-white/10 p-1 rounded-xl flex items-center gap-1 shrink-0">
                <button
                  onClick={() => setTxFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    txFilter === 'all' ? 'bg-cyan-500 text-black shadow-md' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  All
                </button>
                <button
                  onClick={() => setTxFilter('deposit')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    txFilter === 'deposit' ? 'bg-emerald-500 text-black shadow-md' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Deposits
                </button>
                <button
                  onClick={() => setTxFilter('withdrawal')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    txFilter === 'withdrawal' ? 'bg-rose-500 text-white shadow-md' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Withdrawals
                </button>
                <button
                  onClick={() => setTxFilter('trade')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    txFilter === 'trade' ? 'bg-blue-500 text-white shadow-md' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Trades
                </button>
              </div>

              {/* Refresh button */}
              <button
                onClick={handleRefreshTransactions}
                disabled={isRefreshingTx || !account}
                className="p-2.5 bg-white/5 hover:bg-white/10 disabled:opacity-40 border border-white/10 rounded-xl text-gray-300 hover:text-white transition-all shrink-0"
                title="Refresh Transactions from Server"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshingTx ? 'animate-spin text-cyan-400' : ''}`} />
              </button>
            </div>
          </div>

          {/* TRANSACTIONS TABLE */}
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/30">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-white/5 text-gray-400 uppercase tracking-wider font-bold border-b border-white/10 text-[11px]">
                  <th className="py-3.5 px-4">Transaction ID</th>
                  <th className="py-3.5 px-4">Type & Gateway</th>
                  <th className="py-3.5 px-4">Date & Time</th>
                  <th className="py-3.5 px-4 text-right">Amount</th>
                  <th className="py-3.5 px-4 text-right">Balance After</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono">
                {displayTransactions.length > 0 ? (
                  displayTransactions.map((tx) => {
                    const actionType = (tx.action_type || '').toLowerCase();
                    const isDeposit = actionType.includes('deposit') || actionType === 'topup' || (actionType === 'transfer' && tx.amount > 0);
                    const isWithdrawal = actionType.includes('withdrawal') || actionType.includes('withdraw') || (actionType === 'transfer' && tx.amount < 0);
                    const isTrade = actionType === 'buy' || actionType === 'sell';
                    const isPositive = tx.amount >= 0;
                    const formattedDate = new Date(tx.transaction_time * 1000).toLocaleString('en-US', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    });

                    const defaultLabel = isDeposit
                      ? 'Account Deposit'
                      : isWithdrawal
                        ? 'Account Withdrawal'
                        : actionType === 'sell'
                          ? 'Contract Payout'
                          : actionType === 'buy'
                            ? 'Contract Stake'
                            : (tx.action_type || 'Transaction').toUpperCase();

                    return (
                      <tr key={tx.transaction_id} className="hover:bg-white/5 transition-colors group">
                        <td className="py-3.5 px-4 font-bold text-gray-300 group-hover:text-cyan-300">
                          #{tx.transaction_id}
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 font-sans">
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isTrade
                                ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                                : isDeposit
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            }`}>
                              {isTrade ? <ArrowRightLeft className="w-4 h-4" /> : isDeposit ? <ArrowDownRight className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                            </div>
                            <div>
                              <p className="font-bold text-white text-xs leading-snug">
                                {tx.display_name || defaultLabel}
                              </p>
                              {tx.longcode && (
                                <p className="text-[10px] text-gray-400 truncate max-w-xs">
                                  {tx.longcode}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-gray-300 font-sans text-xs">
                          {formattedDate}
                        </td>

                        <td className={`py-3.5 px-4 text-right font-black text-sm tabular-nums ${
                          isPositive ? 'text-emerald-400' : 'text-rose-400'
                        }`}>
                          {isPositive ? '+' : '-'}{Math.abs(tx.amount).toFixed(currencyCfg.decimals)} {activeCurrency}
                        </td>

                        <td className="py-3.5 px-4 text-right font-bold text-gray-200 tabular-nums">
                          {tx.balance_after !== undefined ? Number(tx.balance_after).toFixed(currencyCfg.decimals) : '0.00'} {activeCurrency}
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Successful</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-gray-400 font-sans">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <FileText className="w-8 h-8 text-gray-500 opacity-60" />
                        <p className="text-sm font-semibold">
                          {!account ? 'Sign in to view your Deriv ledger' : 'No transactions found'}
                        </p>
                        <p className="text-xs text-gray-500">
                          {!account
                            ? 'Connect your Deriv account to synchronize deposits, withdrawals, and trade settlements'
                            : searchTerm
                              ? 'Try adjusting your search query or filters'
                              : 'No entries match this filter on the current account'}
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-gray-400 gap-2 pt-2">
            <p>
              Showing <span className="text-white font-bold tabular-nums">{displayTransactions.length}</span> transaction record(s)
            </p>
            <p className="text-[11px] text-gray-500">
              * Ledger is synchronized directly with your Deriv server records
            </p>
          </div>

        </div>
      )}

    </div>
  );
};


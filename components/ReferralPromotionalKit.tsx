import React, { useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Info,
  Loader2,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { PROMO_CAMPAIGNS, PromoCampaign } from '../src/data/promoCampaigns';
import { downloadPromoBannerPng, renderPromoBannerDataUrl } from '../src/utils/promoBannerCanvas';

interface ReferralPromotionalKitProps {
  realAccountId: string | null;
  onRequireRealAccount?: () => void;
  onPreviewWebPage: (campaign: PromoCampaign) => void;
  onPreviewInstallPage?: () => void;
}

export const ReferralPromotionalKit: React.FC<ReferralPromotionalKitProps> = ({
  realAccountId,
  onRequireRealAccount,
  onPreviewWebPage,
  onPreviewInstallPage,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'calculator' | 'install' | 'pages' | 'images'>('calculator');

  // Interactive Calculator State
  const [referredUsers, setReferredUsers] = useState<number>(25);
  const [tradesPerDay, setTradesPerDay] = useState<number>(10);
  const [avgStakeUsd, setAvgStakeUsd] = useState<number>(15);
  const [showDerivCommissionNote, setShowDerivCommissionNote] = useState<boolean>(false);

  // Copy & Download states
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadingSlug, setDownloadingSlug] = useState<string | null>(null);
  const [previewBanner, setPreviewBanner] = useState<{
    campaign: PromoCampaign;
    dataUrl: string;
    shareUrl: string;
  } | null>(null);
  const [loadingBannerSlug, setLoadingBannerSlug] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://bynextrader.com';

  const getCampaignUrl = (slug: string) => {
    const code = realAccountId || 'YOUR_CR_ID';
    return `${origin}/promo/${slug}?startapp=${encodeURIComponent(code)}`;
  };

  const installPageUrl = realAccountId
    ? `${origin}/install?startapp=${encodeURIComponent(realAccountId)}`
    : `${origin}/install?startapp=YOUR_CR_ID`;

  const installButtonUrl = realAccountId
    ? `${origin}/?startapp=${encodeURIComponent(realAccountId)}&install=1`
    : `${origin}/?startapp=YOUR_CR_ID&install=1`;

  const installShareCaption = `Install the Bynex Trader app (powered by Deriv) directly on your phone or desktop in one tap: ${installPageUrl}`;

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShareWhatsApp = (campaign: PromoCampaign) => {
    if (!realAccountId && onRequireRealAccount) {
      onRequireRealAccount();
      return;
    }
    const url = getCampaignUrl(campaign.slug);
    const caption = campaign.shareCaption.replace('{LINK}', url);
    window.location.href = `https://wa.me/?text=${encodeURIComponent(caption)}`;
  };

  const handleShareTelegram = (campaign: PromoCampaign) => {
    if (!realAccountId && onRequireRealAccount) {
      onRequireRealAccount();
      return;
    }
    const url = getCampaignUrl(campaign.slug);
    const text = campaign.shareCaption.replace(' {LINK}', '').replace('{LINK}', '');
    window.location.href = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  };

  const handleDownloadBanner = async (campaign: PromoCampaign) => {
    const code = realAccountId || 'PARTNER';
    const url = getCampaignUrl(campaign.slug);
    setDownloadingSlug(campaign.slug);
    try {
      await downloadPromoBannerPng(campaign, code, url);
    } finally {
      setDownloadingSlug(null);
    }
  };

  const handleOpenBannerPreview = async (campaign: PromoCampaign) => {
    const code = realAccountId || 'PARTNER';
    const url = getCampaignUrl(campaign.slug);
    setLoadingBannerSlug(campaign.slug);
    try {
      const dataUrl = await renderPromoBannerDataUrl(campaign, code, url);
      if (dataUrl) {
        setPreviewBanner({ campaign, dataUrl, shareUrl: url });
      }
    } finally {
      setLoadingBannerSlug(null);
    }
  };

  // Commission math (2% on every trade amount)
  const calc = useMemo(() => {
    const users = Math.max(1, Number.isFinite(referredUsers) ? referredUsers : 1);
    const trades = Math.max(1, Number.isFinite(tradesPerDay) ? tradesPerDay : 1);
    const stake = Math.max(1, Number.isFinite(avgStakeUsd) ? avgStakeUsd : 1);

    const commissionRate = 0.02;
    const perTradeCommission = stake * commissionRate;
    const dailyVolume = users * trades * stake;
    const dailyEarnings = dailyVolume * commissionRate;
    const monthlyVolume = dailyVolume * 30;
    const monthlyEarnings = dailyEarnings * 30;
    const yearlyEarnings = dailyEarnings * 365;
    const monthlyPerUser = trades * stake * commissionRate * 30;

    return {
      perTradeCommission,
      dailyVolume,
      dailyEarnings,
      monthlyVolume,
      monthlyEarnings,
      yearlyEarnings,
      monthlyPerUser,
    };
  }, [referredUsers, tradesPerDay, avgStakeUsd]);

  return (
    <div className="space-y-4">
      {/* Section Header & Segmented Switch */}
      <div className="bg-white/5 border border-white/10 p-4 sm:p-5 rounded-3xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wide text-white">
              Partner Growth Kit &amp; Earnings Calculator
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Project your 2% trade commissions, share 6 high-converting registration pages, and download ready-to-post promo banners.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-black/40 border border-white/10 rounded-xl self-start sm:self-auto overflow-x-auto max-w-full no-scrollbar">
            {[
              { id: 'calculator' as const, label: 'Earnings Calculator', icon: Calculator },
              { id: 'install' as const, label: 'App Install Page', icon: Smartphone },
              { id: 'pages' as const, label: `Web Pages (${PROMO_CAMPAIGNS.length})`, icon: ExternalLink },
              { id: 'images' as const, label: `Promo Images (${PROMO_CAMPAIGNS.length})`, icon: ImageIcon },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? tab.id === 'install'
                        ? 'bg-[#01875f] text-white'
                        : 'bg-red-600 text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* SUB-TAB 1: INTERACTIVE COMMISSION CALCULATOR */}
        {activeSubTab === 'calculator' && (
          <div className="space-y-4 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-gray-400 font-semibold">Quick Presets:</span>
                {[
                  { label: 'Starter (10 users)', u: 10, t: 5, s: 10 },
                  { label: 'Growth (50 users)', u: 50, t: 10, s: 15 },
                  { label: 'Community (200 users)', u: 200, t: 12, s: 25 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setReferredUsers(preset.u);
                      setTradesPerDay(preset.t);
                      setAvgStakeUsd(preset.s);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-black/30 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-gray-300 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowDerivCommissionNote((v) => !v)}
                className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 flex items-center gap-1"
              >
                <Info className="w-3.5 h-3.5" />
                <span>{showDerivCommissionNote ? 'Hide Official Deriv Check' : 'Check Official Deriv Commission Rules'}</span>
              </button>
            </div>

            {showDerivCommissionNote && (
              <div className="bg-[#090d14] border border-amber-500/30 rounded-2xl p-4 text-xs text-gray-300 space-y-2 leading-relaxed">
                <p className="font-bold text-amber-300">
                  Official Deriv Commission Comparison (Important Notice)
                </p>
                <ul className="space-y-1.5 list-disc pl-4">
                  <li>
                    <strong>App Referral Rate Here (2% of Trade Stake):</strong> Bynex Trader pays a flat{' '}
                    <span className="text-emerald-300 font-semibold">2% commission per real trade stake</span> funded from your registered Deriv App Markup pool.
                  </li>
                  <li>
                    <strong>Official Deriv API App Markup Limit:</strong> Deriv allows registered App IDs to configure up to{' '}
                    <span className="text-white font-semibold">3% app markup</span> (<code className="text-gray-200">app_markup_percentage</code>) on options contracts executed via your app.
                  </li>
                  <li>
                    <strong>Official Deriv Affiliate Program Rates:</strong> Under Deriv&apos;s standard partner portal, official affiliate payouts are{' '}
                    <span className="text-white font-semibold">30%–45% Net Revenue Share</span> (monthly) or{' '}
                    <span className="text-white font-semibold">0.4%–1.5% Digital Options Turnover</span> (scaled inversely by win probability; 0% at ≥95% probability),{' '}
                    <span className="text-white font-semibold">40% of client fee</span> on Multipliers/Accumulators/Turbos, and{' '}
                    <span className="text-white font-semibold">0.8%</span> on Lookbacks—rather than a universal 2% turnover commission from Deriv directly.
                  </li>
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Sliders Column */}
              <div className="lg:col-span-6 bg-[#090d14] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label className="font-semibold text-gray-300">Referred Active Traders</label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={referredUsers}
                      onChange={(e) => setReferredUsers(Math.max(1, Number(e.target.value) || 1))}
                      className="w-24 text-right bg-black/50 border border-white/15 rounded-lg px-2 py-1 text-xs font-mono font-bold text-white outline-none focus:border-red-500"
                    />
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={500}
                    value={Math.min(500, referredUsers)}
                    onChange={(e) => setReferredUsers(Number(e.target.value))}
                    className="w-full accent-red-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-gray-500 font-mono">
                    <span>1 trader</span>
                    <span>250 traders</span>
                    <span>500+ traders</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label className="font-semibold text-gray-300">Avg. Trades per User / Day</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={tradesPerDay}
                      onChange={(e) => setTradesPerDay(Math.max(1, Number(e.target.value) || 1))}
                      className="w-24 text-right bg-black/50 border border-white/15 rounded-lg px-2 py-1 text-xs font-mono font-bold text-white outline-none focus:border-red-500"
                    />
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={50}
                    value={Math.min(50, tradesPerDay)}
                    onChange={(e) => setTradesPerDay(Number(e.target.value))}
                    className="w-full accent-red-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-gray-500 font-mono">
                    <span>1 trade/day</span>
                    <span>25 trades/day</span>
                    <span>50+ trades/day</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label className="font-semibold text-gray-300">Avg. Stake per Trade (USD)</label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={avgStakeUsd}
                      onChange={(e) => setAvgStakeUsd(Math.max(1, Number(e.target.value) || 1))}
                      className="w-24 text-right bg-black/50 border border-white/15 rounded-lg px-2 py-1 text-xs font-mono font-bold text-white outline-none focus:border-red-500"
                    />
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={250}
                    value={Math.min(250, avgStakeUsd)}
                    onChange={(e) => setAvgStakeUsd(Number(e.target.value))}
                    className="w-full accent-red-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-gray-500 font-mono">
                    <span>$1</span>
                    <span>$125</span>
                    <span>$250+</span>
                  </div>
                </div>
              </div>

              {/* Projections Column */}
              <div className="lg:col-span-6 bg-[#090d14] border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Estimated Monthly Commission (2%)
                  </p>
                  <p className="text-3xl sm:text-4xl font-black text-emerald-400 tabular-nums mt-1">
                    ${calc.monthlyEarnings.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    <span className="text-xs font-bold text-gray-400 ml-1.5">USD / mo</span>
                  </p>
                  <p className="text-xs text-gray-400 mt-1 tabular-nums">
                    Based on ${calc.monthlyVolume.toLocaleString()} monthly trading volume across {referredUsers} active traders
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10">
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Daily Earnings</p>
                    <p className="text-lg font-black text-white tabular-nums mt-0.5">
                      ${calc.dailyEarnings.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Yearly Projection</p>
                    <p className="text-lg font-black text-amber-400 tabular-nums mt-0.5">
                      ${calc.yearlyEarnings.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Per Single Trade</p>
                    <p className="text-sm font-bold text-gray-200 tabular-nums mt-0.5">
                      ${calc.perTradeCommission.toFixed(2)} (2% of ${avgStakeUsd})
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Avg. Value / User / Mo</p>
                    <p className="text-sm font-bold text-emerald-300 tabular-nums mt-0.5">
                      ${calc.monthlyPerUser.toFixed(2)} / trader
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: GOOGLE PLAY STYLE PWA INSTALL PAGE */}
        {activeSubTab === 'install' && (
          <div className="space-y-4 pt-2 border-t border-white/10">
            {!realAccountId && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
                <span>
                  Preview your Google Play–style app install page below. Activate or switch to your Real account to embed your <code className="font-mono">CR</code> referral ID into the Install button.
                </span>
                {onRequireRealAccount && (
                  <button
                    type="button"
                    onClick={onRequireRealAccount}
                    className="px-3 py-1 rounded-lg bg-amber-500 text-black font-bold text-[11px] whitespace-nowrap shrink-0"
                  >
                    Activate Real Account
                  </button>
                )}
              </div>
            )}

            <div className="bg-[#131314] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5">
              {/* Store-style preview header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                <div className="flex items-start gap-4 min-w-0">
                  <img
                    src="/pwa-192x192.png"
                    alt="Bynex Trader App Icon"
                    className="w-16 h-16 rounded-2xl border border-white/10 shadow-lg shrink-0 object-cover"
                  />
                  <div className="min-w-0 space-y-1">
                    <h4 className="text-lg font-bold text-white leading-tight">
                      Bynex Trader — App Install Page
                    </h4>
                    <p className="text-xs font-semibold text-[#00c88c]">
                      Powered by Deriv
                    </p>
                    <p className="text-xs text-[#9aa0a6]">
                      2.4 MB · 18+ · Android, iOS &amp; Desktop PWA
                      {realAccountId ? ` · Partner ID: ${realAccountId}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onPreviewInstallPage?.()}
                    className="px-4 py-2.5 rounded-lg bg-[#01875f] hover:bg-[#00a173] text-xs font-bold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview Install Page</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!realAccountId && onRequireRealAccount) {
                        onRequireRealAccount();
                        return;
                      }
                      void handleCopy(installPageUrl, 'install_page_url');
                    }}
                    className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    {copiedKey === 'install_page_url' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00c88c]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'install_page_url' ? 'Copied Page Link' : 'Copy Page Link'}</span>
                  </button>
                </div>
              </div>

              {/* Embedded links breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-4 border-t border-white/10">
                <div className="bg-[#1b1c1f] border border-white/10 rounded-xl p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#9aa0a6]">
                      Shareable Store Page URL
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!realAccountId && onRequireRealAccount) {
                          onRequireRealAccount();
                          return;
                        }
                        void handleCopy(installPageUrl, 'install_page_inline');
                      }}
                      className="text-[11px] font-semibold text-[#00c88c] hover:underline"
                    >
                      {copiedKey === 'install_page_inline' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-[11px] font-mono text-white break-all">{installPageUrl}</p>
                </div>

                <div className="bg-[#1b1c1f] border border-white/10 rounded-xl p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#9aa0a6]">
                      Install Button Embedded Referral Link
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!realAccountId && onRequireRealAccount) {
                          onRequireRealAccount();
                          return;
                        }
                        void handleCopy(installButtonUrl, 'install_btn_inline');
                      }}
                      className="text-[11px] font-semibold text-[#00c88c] hover:underline"
                    >
                      {copiedKey === 'install_btn_inline' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <p className="text-[11px] font-mono text-[#d2e3fc] break-all">{installButtonUrl}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-[#9aa0a6] max-w-xl">
                  When visitors tap <strong className="text-white">Install</strong> on this page, your referral ID is embedded in both the Install button link and the dynamic PWA launch manifest, so opening the installed app keeps them tagged to your account.
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!realAccountId && onRequireRealAccount) {
                        onRequireRealAccount();
                        return;
                      }
                      window.location.href = `https://wa.me/?text=${encodeURIComponent(installShareCaption)}`;
                    }}
                    className="px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!realAccountId && onRequireRealAccount) {
                        onRequireRealAccount();
                        return;
                      }
                      const text = 'Install the Bynex Trader app (powered by Deriv) directly on your phone or desktop in one tap:';
                      window.location.href = `https://t.me/share/url?url=${encodeURIComponent(installPageUrl)}&text=${encodeURIComponent(text)}`;
                    }}
                    className="px-3.5 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Telegram</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 3: 6 HIGH-CONVERTING REGISTRATION WEB PAGES */}
        {activeSubTab === 'pages' && (
          <div className="space-y-3 pt-2 border-t border-white/10">
            {!realAccountId && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
                <span>
                  Preview all 6 registration pages below. Create or switch to your Real USD account to embed your active <code className="font-mono">CR</code> referral ID automatically.
                </span>
                {onRequireRealAccount && (
                  <button
                    type="button"
                    onClick={onRequireRealAccount}
                    className="px-3 py-1 rounded-lg bg-amber-500 text-black font-bold text-[11px] whitespace-nowrap shrink-0"
                  >
                    Activate Real Account
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {PROMO_CAMPAIGNS.map((campaign) => {
                const pageUrl = getCampaignUrl(campaign.slug);
                const isCopied = copiedKey === `page_${campaign.slug}`;
                return (
                  <div
                    key={campaign.slug}
                    className="bg-[#090d14] border border-white/10 rounded-2xl overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative h-36 bg-[#111722] overflow-hidden">
                        <img
                          src={campaign.imageUrl}
                          alt={campaign.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#090d14] via-[#090d14]/40 to-transparent" />
                        <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-gray-200 truncate">
                            {campaign.audienceTag}
                          </span>
                          <span className="text-[10px] font-mono text-gray-300 shrink-0">
                            /promo/{campaign.slug}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 space-y-2">
                        <h4 className="text-sm font-bold text-white leading-snug">{campaign.name}</h4>
                        <p className="text-xs text-gray-400 line-clamp-2">{campaign.headline}</p>
                        <div className="bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-[10px] font-mono text-gray-300 truncate">
                          {pageUrl}
                        </div>
                      </div>
                    </div>

                    <div className="px-4 pb-4 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => onPreviewWebPage(campaign)}
                          className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview Page</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!realAccountId && onRequireRealAccount) {
                              onRequireRealAccount();
                              return;
                            }
                            void handleCopy(pageUrl, `page_${campaign.slug}`);
                          }}
                          className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white flex items-center justify-center gap-1.5"
                        >
                          {isCopied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{isCopied ? 'Copied' : 'Copy Link'}</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleShareWhatsApp(campaign)}
                          className="flex-1 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-semibold flex items-center justify-center gap-1"
                        >
                          <Share2 className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShareTelegram(campaign)}
                          className="flex-1 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 font-semibold flex items-center justify-center gap-1"
                        >
                          <Share2 className="w-3 h-3" />
                          <span>Telegram</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SUB-TAB 3: 6 DOWNLOADABLE BRANDED PROMO IMAGES */}
        {activeSubTab === 'images' && (
          <div className="space-y-3 pt-2 border-t border-white/10">
            <p className="text-xs text-gray-400">
              Every promotional image is rendered at <span className="font-mono text-gray-200">1200×628</span> with your partner code, personal referral registration link, and key metrics embedded directly on the graphic.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {PROMO_CAMPAIGNS.map((campaign) => {
                const pageUrl = getCampaignUrl(campaign.slug);
                const caption = campaign.shareCaption.replace('{LINK}', pageUrl);
                const isCaptionCopied = copiedKey === `cap_${campaign.slug}`;
                const isDownloading = downloadingSlug === campaign.slug;
                const isLoadingPreview = loadingBannerSlug === campaign.slug;

                return (
                  <div
                    key={campaign.slug}
                    className="bg-[#090d14] border border-white/10 rounded-2xl overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative h-40 bg-[#111722] overflow-hidden">
                        <img
                          src={campaign.imageUrl}
                          alt={`${campaign.name} banner`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#090d14] via-[#090d14]/45 to-transparent" />
                        <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between text-[10px] font-mono text-gray-200">
                          <span>1200×628 PNG</span>
                          <span>REF: {realAccountId || 'YOUR_CR_ID'}</span>
                        </div>
                        <div className="absolute bottom-2.5 left-3 right-3">
                          <p className="text-xs font-bold text-white leading-tight">{campaign.name}</p>
                          <p className="text-[10px] text-gray-300 truncate mt-0.5">{campaign.badgeText}</p>
                        </div>
                      </div>

                      <div className="p-3.5 space-y-2">
                        <p className="text-[11px] text-gray-300 leading-relaxed line-clamp-2">
                          {caption}
                        </p>
                      </div>
                    </div>

                    <div className="px-3.5 pb-3.5 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isLoadingPreview}
                          onClick={() => void handleOpenBannerPreview(campaign)}
                          className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          {isLoadingPreview ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>View Graphic</span>
                        </button>
                        <button
                          type="button"
                          disabled={isDownloading}
                          onClick={() => void handleDownloadBanner(campaign)}
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                          <span>Download PNG</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleCopy(caption, `cap_${campaign.slug}`)}
                        className="w-full py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-semibold text-gray-300 flex items-center justify-center gap-1.5"
                      >
                        {isCaptionCopied ? <CheckCircle2 className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{isCaptionCopied ? 'Post Caption & Link Copied!' : 'Copy Post Caption + Link'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Rendered Composite Banner Lightbox */}
      {previewBanner && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewBanner(null)}
        >
          <div
            className="max-w-4xl w-full bg-[#111722] border border-white/15 rounded-2xl p-4 sm:p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white">{previewBanner.campaign.name} — Shareable Banner</h4>
                <p className="text-xs font-mono text-gray-400 truncate">{previewBanner.shareUrl}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewBanner(null)}
                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <img
              src={previewBanner.dataUrl}
              alt={`${previewBanner.campaign.name} generated graphic`}
              className="w-full rounded-xl border border-white/10"
            />

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopy(previewBanner.shareUrl, 'modal_url')}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5"
              >
                {copiedKey === 'modal_url' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'modal_url' ? 'Link Copied' : 'Copy Referral URL'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadBanner(previewBanner.campaign)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PNG Image</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

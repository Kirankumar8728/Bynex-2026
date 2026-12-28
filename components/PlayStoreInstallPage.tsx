import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Lock,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share2,
  Shield,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { PROMO_CAMPAIGNS } from '../src/data/promoCampaigns';

interface PlayStoreInstallPageProps {
  referrerId?: string | null;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isInIframe: boolean;
  isInstalling: boolean;
  onInstall: () => Promise<boolean>;
  onSignup: () => void;
  onEnterTerminal: () => void;
  onClosePreview?: () => void;
  isPreview?: boolean;
}

export const PlayStoreInstallPage: React.FC<PlayStoreInstallPageProps> = ({
  referrerId,
  isInstallable,
  isInstalled,
  isIOS,
  isInIframe,
  isInstalling,
  onInstall,
  onSignup,
  onEnterTerminal,
  onClosePreview,
  isPreview = false,
}) => {
  const [copiedKey, setCopiedKey] = useState<'page' | 'install' | null>(null);
  const [installPhase, setInstallPhase] = useState<'idle' | 'installing' | 'installed'>(
    isInstalled ? 'installed' : 'idle'
  );
  const [installProgress, setInstallProgress] = useState<number>(isInstalled ? 100 : 0);
  const [showInstructions, setShowInstructions] = useState<boolean>(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [showFullAbout, setShowFullAbout] = useState<boolean>(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const cleanRef = useMemo(() => {
    if (!referrerId) return '';
    return referrerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  }, [referrerId]);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://bynextrader.com';

  // Exact shareable URL of this Google Play–style install page
  const installPageUrl = useMemo(() => {
    if (cleanRef) {
      return `${origin}/install?startapp=${encodeURIComponent(cleanRef)}`;
    }
    return `${origin}/install`;
  }, [origin, cleanRef]);

  // Exact referral URL embedded into the Install button (preserves startapp & auto-triggers native install)
  const referralInstallUrl = useMemo(() => {
    if (cleanRef) {
      return `${origin}/?startapp=${encodeURIComponent(cleanRef)}&install=1`;
    }
    return `${origin}/?install=1`;
  }, [origin, cleanRef]);

  const referralOpenUrl = useMemo(() => {
    if (cleanRef) {
      return `${origin}/?startapp=${encodeURIComponent(cleanRef)}`;
    }
    return `${origin}/`;
  }, [origin, cleanRef]);

  // Dynamically swap manifest link to referral-aware manifest so installed standalone PWAs launch with ?startapp=CR...
  useEffect(() => {
    if (typeof document === 'undefined' || !cleanRef) return;
    const selector = 'link[rel="manifest"]';
    const existing = document.querySelector<HTMLLinkElement>(selector);
    const prevHref = existing?.getAttribute('href') || null;
    const targetHref = `/api/pwa-manifest?startapp=${encodeURIComponent(cleanRef)}`;

    let linkEl = existing;
    let created = false;
    if (!linkEl) {
      linkEl = document.createElement('link');
      linkEl.rel = 'manifest';
      document.head.appendChild(linkEl);
      created = true;
    }
    linkEl.href = targetHref;

    return () => {
      if (created && linkEl?.parentNode) {
        linkEl.parentNode.removeChild(linkEl);
      } else if (linkEl && prevHref) {
        linkEl.href = prevHref;
      }
    };
  }, [cleanRef]);

  useEffect(() => {
    if (isInstalled) {
      setInstallPhase('installed');
      setInstallProgress(100);
    }
  }, [isInstalled]);

  // Animate circular Play Store progress ring while native prompt or confirmation runs
  useEffect(() => {
    if (installPhase !== 'installing') return;
    const timer = window.setInterval(() => {
      setInstallProgress((prev) => (prev >= 90 ? 90 : prev + 12));
    }, 140);
    return () => window.clearInterval(timer);
  }, [installPhase]);

  const persistReferralAndTrack = (eventSource = 'pwa_install_page') => {
    if (!cleanRef || isPreview) return;
    try {
      localStorage.setItem('referral_code', cleanRef);
      localStorage.setItem('desi_ref', cleanRef);
      localStorage.setItem('desi_ref_source', eventSource);
      const sessionKey = `ref_install_click_${cleanRef}`;
      if (!sessionStorage.getItem(sessionKey)) {
        sessionStorage.setItem(sessionKey, '1');
        void fetch('/api/referrals/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventType: 'click',
            referrerId: cleanRef,
            source: eventSource,
            landingPath: '/install',
          }),
        }).catch(() => {
          sessionStorage.removeItem(sessionKey);
        });
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleCopy = async (text: string, key: 'page' | 'install') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShare = async () => {
    const shareText = cleanRef
      ? `Install the Bynex Trader app (powered by Deriv) via my invite link: ${installPageUrl}`
      : `Install the Bynex Trader web app (powered by Deriv): ${installPageUrl}`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Bynex Trader',
          text: shareText,
          url: installPageUrl,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    await handleCopy(installPageUrl, 'page');
  };

  const handlePrimaryInstall = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    persistReferralAndTrack('pwa_install_page_button');

    // When running inside a preview iframe without native install prompt, let the referral link open a full tab
    if (isInIframe && !isInstallable) {
      return;
    }

    e.preventDefault();

    if (installPhase === 'installed') {
      if (cleanRef) {
        persistReferralAndTrack('pwa_install_page_open');
      }
      onEnterTerminal();
      return;
    }

    // Ensure the current browser URL retains ?startapp=... before triggering native install
    if (cleanRef && typeof window !== 'undefined') {
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set('startapp', cleanRef);
        window.history.replaceState({}, '', nextUrl.pathname + nextUrl.search);
      } catch {
        // ignore URL errors
      }
    }

    if (isInstallable) {
      setInstallPhase('installing');
      setInstallProgress(18);
      const accepted = await onInstall();
      if (accepted) {
        setInstallProgress(100);
        setInstallPhase('installed');
      } else {
        setInstallProgress(0);
        setInstallPhase('idle');
        setShowInstructions(true);
      }
      return;
    }

    setShowInstructions(true);
  };

  const scrollCarousel = (dir: -1 | 1) => {
    if (!carouselRef.current) return;
    carouselRef.current.scrollBy({ left: dir * 340, behavior: 'smooth' });
  };

  const screenshots = useMemo(
    () =>
      PROMO_CAMPAIGNS.map((c) => ({
        slug: c.slug,
        title: c.name,
        caption: c.headline,
        src: c.imageUrl,
      })),
    []
  );

  // Circular progress ring dimensions
  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - Math.min(100, installProgress) / 100);

  return (
    <div className="min-h-screen bg-[#131314] text-[#e8eaed] font-sans selection:bg-[#01875f]/40">
      {/* Preview notice bar when opened from inside Refer & Earn */}
      {isPreview && onClosePreview && (
        <div className="bg-[#1b1c1f] border-b border-white/10 px-4 sm:px-8 py-2.5 flex items-center justify-between gap-4">
          <p className="text-xs text-[#bdc1c6] truncate">
            App Install Page Preview
            {cleanRef ? ` · Embedded referral ID: ${cleanRef}` : ' · Activate a Real account to embed your referral ID'}
          </p>
          <button
            type="button"
            onClick={onClosePreview}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close Preview</span>
          </button>
        </div>
      )}

      {/* Clean 3-zone Top Bar */}
      <header className="max-w-5xl mx-auto px-5 sm:px-8 h-16 border-b border-white/10 flex items-center justify-between gap-8">
        <a
          href={referralOpenUrl}
          onClick={(e) => {
            e.preventDefault();
            if (isPreview && onClosePreview) {
              onClosePreview();
            } else {
              onEnterTerminal();
            }
          }}
          className="text-base font-bold tracking-tight text-white flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4 text-[#9aa0a6]" />
          <span>Bynex App</span>
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9aa0a6]">
          <a href="#overview" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Overview
          </a>
          <a href="#screenshots" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Screenshots
          </a>
          <a href="#about" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            About
          </a>
          <a href="#data-safety" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Data safety
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <a
            href={referralInstallUrl}
            target={isInIframe && !isInstallable ? '_blank' : undefined}
            rel={isInIframe && !isInstallable ? 'noopener noreferrer' : undefined}
            onClick={(e) => void handlePrimaryInstall(e)}
            className="px-4 py-2 rounded-lg bg-[#01875f] hover:bg-[#00a173] text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
          >
            {installPhase === 'installed' ? 'Open' : 'Install'}
          </a>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 sm:px-8 py-8 sm:py-12 space-y-12">
        {/* Google Play Store App Hero */}
        <section id="overview" className="space-y-7">
          <div className="flex items-start justify-between gap-6">
            <div className="space-y-2 min-w-0 flex-1">
              <h1
                className="font-bold tracking-tight text-white leading-[1.1]"
                style={{ fontSize: 'clamp(1.9rem, 3.8vw, 3rem)', textWrap: 'balance' }}
              >
                Bynex Trader
              </h1>
              <p className="text-sm font-semibold text-[#00c88c]">
                Powered by Deriv
              </p>
              <p className="text-xs text-[#9aa0a6]">
                Finance · Trading Terminal · Web App (PWA)
                {cleanRef ? ` · Invited by ${cleanRef}` : ''}
              </p>
            </div>

            {/* App Icon with Play Store Circular Install Ring */}
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 flex items-center justify-center">
              {installPhase === 'installing' && (
                <svg
                  className="absolute inset-0 w-full h-full -rotate-90"
                  viewBox="0 0 100 100"
                  aria-hidden="true"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="4"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r={ringRadius}
                    fill="none"
                    stroke="#00c88c"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                    style={{ transition: 'stroke-dashoffset 140ms ease' }}
                  />
                </svg>
              )}
              <img
                src="/pwa-192x192.png"
                alt="Bynex Trader App Icon"
                referrerPolicy="no-referrer"
                className={`rounded-2xl border border-white/10 shadow-xl object-cover transition-transform duration-200 ${
                  installPhase === 'installing'
                    ? 'w-14 h-14 sm:w-16 sm:h-16 scale-95'
                    : 'w-20 h-20 sm:w-24 sm:h-24'
                }`}
              />
            </div>
          </div>

          {/* Horizontal Google Play Info Strip (real specs only, tabular numerals) */}
          <div className="flex items-center overflow-x-auto no-scrollbar gap-6 sm:gap-8 py-1 text-center">
            <div className="shrink-0 min-w-[78px]">
              <p className="text-sm font-bold text-white tabular-nums">2.4 MB</p>
              <p className="text-[11px] text-[#9aa0a6] mt-0.5">Download size</p>
            </div>
            <div className="h-7 w-px bg-white/10 shrink-0" />
            <div className="shrink-0 min-w-[78px]">
              <p className="text-sm font-bold text-white tabular-nums">18+</p>
              <p className="text-[11px] text-[#9aa0a6] mt-0.5">Age rating</p>
            </div>
            <div className="h-7 w-px bg-white/10 shrink-0" />
            <div className="shrink-0 min-w-[92px]">
              <p className="text-sm font-bold text-white">OAuth 2.0</p>
              <p className="text-[11px] text-[#9aa0a6] mt-0.5">Deriv PKCE auth</p>
            </div>
            <div className="h-7 w-px bg-white/10 shrink-0" />
            <div className="shrink-0 min-w-[96px]">
              <p className="text-sm font-bold text-white">All devices</p>
              <p className="text-[11px] text-[#9aa0a6] mt-0.5">Android, iOS, PC</p>
            </div>
          </div>

          {/* Primary Play Store Install Button Row (embeds specific account referral link!) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={referralInstallUrl}
                data-referral-url={referralInstallUrl}
                data-referrer-id={cleanRef || undefined}
                target={isInIframe && !isInstallable ? '_blank' : undefined}
                rel={isInIframe && !isInstallable ? 'noopener noreferrer' : undefined}
                onClick={(e) => void handlePrimaryInstall(e)}
                className="min-w-[200px] sm:min-w-[230px] flex-1 sm:flex-none px-7 py-3 rounded-lg bg-[#01875f] hover:bg-[#00a173] active:scale-[0.99] text-sm font-semibold text-white flex items-center justify-center gap-2 transition-all whitespace-nowrap shrink-0"
              >
                {installPhase === 'installed' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Open App</span>
                  </>
                ) : installPhase === 'installing' || isInstalling ? (
                  <>
                    <Download className="w-4 h-4 animate-bounce" />
                    <span className="tabular-nums">Installing {installProgress}%</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Install</span>
                  </>
                )}
              </a>

              <button
                type="button"
                onClick={() => void handleShare()}
                className="px-4 py-3 rounded-lg text-sm font-semibold text-[#00c88c] hover:bg-white/5 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopy(referralInstallUrl, 'install')}
                className="px-4 py-3 rounded-lg text-sm font-semibold text-[#bdc1c6] hover:text-white hover:bg-white/5 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedKey === 'install' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#00c88c]" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copiedKey === 'install' ? 'Copied link' : 'Copy install link'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#9aa0a6]">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5" />
                Installs directly as a standalone web app
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5" />
                Available on mobile and desktop browsers
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#00c88c]" />
                Verified Deriv OAuth 2.0
              </span>
            </div>

            {/* Transparent embedded referral link display on the install page */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-2 text-xs text-[#9aa0a6]">
              <span>Install button link:</span>
              <code className="font-mono text-[#d2e3fc] bg-[#1e1f22] px-2.5 py-1 rounded border border-white/10 truncate max-w-full">
                {referralInstallUrl}
              </code>
            </div>
          </div>
        </section>

        {/* Screenshots Gallery */}
        <section id="screenshots" className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              App screenshots
            </h2>
            <div className="hidden sm:flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous screenshots"
                onClick={() => scrollCarousel(-1)}
                className="p-2 rounded-full hover:bg-white/10 text-[#bdc1c6] hover:text-white transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Next screenshots"
                onClick={() => scrollCarousel(1)}
                className="p-2 rounded-full hover:bg-white/10 text-[#bdc1c6] hover:text-white transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            ref={carouselRef}
            className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
          >
            {screenshots.map((shot, idx) => (
              <button
                key={shot.slug}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="snap-start shrink-0 w-[260px] sm:w-[320px] rounded-xl overflow-hidden border border-white/10 bg-[#1b1c1f] text-left group transition-transform hover:scale-[1.01]"
              >
                <div className="relative aspect-[16/10] bg-[#0b0e14] overflow-hidden">
                  {!failedImages[shot.slug] ? (
                    <img
                      src={shot.src}
                      alt={shot.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [shot.slug]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-4 bg-gradient-to-br from-[#1b1c1f] to-[#0b0e14] text-center">
                      <span className="text-sm font-semibold text-white">{shot.title}</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <p className="absolute bottom-2.5 left-3 right-3 text-xs font-semibold text-white truncate">
                    {shot.title}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Two-column Play Store Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12">
          <div className="lg:col-span-8 space-y-10">
            {/* About this app */}
            <section id="about" className="space-y-4 border-t border-white/10 pt-8">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  About this app
                </h2>
                <button
                  type="button"
                  onClick={() => setShowFullAbout((v) => !v)}
                  className="text-xs font-semibold text-[#00c88c] hover:underline whitespace-nowrap shrink-0"
                >
                  {showFullAbout ? 'Show less' : 'Read more'}
                </button>
              </div>
              <p className="text-sm text-[#bdc1c6] leading-relaxed max-w-[68ch]">
                Bynex Trader is an independent options and charting terminal built on the official Deriv API. Monitor live candlestick streams, drag Higher/Lower barrier lines directly on the chart, inspect active open trade start and end timelines, and switch seamlessly between demo practice and real Deriv wallets.
              </p>
              {showFullAbout && (
                <div className="space-y-3 text-sm text-[#9aa0a6] leading-relaxed max-w-[68ch]">
                  <p>
                    Install Bynex Trader as a standalone web app on Android, iPhone, or desktop for instant full-screen launch without browser bars. All credentials are handled exclusively through Deriv OAuth 2.0 with PKCE — Bynex Trader never sees or stores your Deriv password.
                  </p>
                  <p>
                    Important risk notice: Bynex Trader is not an official Deriv application. Financial options and leveraged instruments carry significant risk of loss. Practice on your virtual demo account before trading real funds.
                  </p>
                </div>
              )}
              <p className="text-xs text-[#9aa0a6]">
                Finance · Trading Tools · Charts &amp; Indicators · Powered by Deriv API
              </p>
            </section>

            {/* What's new */}
            <section className="space-y-3 border-t border-white/10 pt-8">
              <h2 className="text-lg font-bold text-white tracking-tight">
                What&apos;s new
              </h2>
              <ul className="space-y-2 text-sm text-[#bdc1c6] leading-relaxed list-disc pl-5">
                <li>Drag-to-adjust barrier lines with live offset synchronization on mouse and touch screens.</li>
                <li>Persistent chart scroll position — panning left or right stays locked while live candles update.</li>
                <li>Transparent start and end time guide lines on open positions.</li>
                <li>Direct referral-tagged PWA install flow for partner invites.</li>
              </ul>
            </section>

            {/* Data safety */}
            <section id="data-safety" className="space-y-4 border-t border-white/10 pt-8">
              <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                Data safety
              </h2>
              <p className="text-sm text-[#9aa0a6] leading-relaxed max-w-[68ch]">
                Safety starts with understanding how this web app handles your account and session data.
              </p>
              <div className="border border-white/10 rounded-xl p-5 space-y-4 bg-[#1b1c1f]">
                <div className="flex items-start gap-3">
                  <Lock className="w-5 h-5 text-[#9aa0a6] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-white">No Deriv password stored</p>
                    <p className="text-xs text-[#9aa0a6] mt-0.5">
                      Sign-in runs exclusively through Deriv&apos;s official OAuth 2.0 PKCE portal.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Shield className="w-5 h-5 text-[#9aa0a6] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-white">Funds stay on Deriv</p>
                    <p className="text-xs text-[#9aa0a6] mt-0.5">
                      Deposits, withdrawals, P2P, and KYC verification open directly on Deriv portals.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Globe className="w-5 h-5 text-[#9aa0a6] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-white">Data encrypted in transit</p>
                    <p className="text-xs text-[#9aa0a6] mt-0.5">
                      All market quotes and order streams run over encrypted HTTPS and WSS connections.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Quick Start & Support */}
          <aside className="lg:col-span-4 space-y-6 border-t lg:border-t-0 border-white/10 pt-8 lg:pt-8">
            <div className="border border-white/10 rounded-xl p-5 bg-[#1b1c1f] space-y-4">
              <h3 className="text-sm font-bold text-white">Get started after installing</h3>
              <p className="text-xs text-[#9aa0a6] leading-relaxed">
                Install the app to your home screen, then create or sign in to your Deriv account. New accounts start with a virtual demo wallet.
              </p>
              <button
                type="button"
                onClick={() => {
                  persistReferralAndTrack('pwa_install_page_signup');
                  onSignup();
                }}
                className="w-full py-2.5 px-4 rounded-lg bg-white text-[#131314] hover:bg-gray-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Create Deriv Account</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  persistReferralAndTrack('pwa_install_page_terminal');
                  onEnterTerminal();
                }}
                className="w-full py-2.5 px-4 rounded-lg border border-white/15 hover:bg-white/5 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Open Web Terminal</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="border border-white/10 rounded-xl p-5 bg-[#1b1c1f] space-y-3">
              <h3 className="text-sm font-bold text-white">App info</h3>
              <dl className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9aa0a6]">Platform</dt>
                  <dd className="text-white font-medium text-right">Progressive Web App</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9aa0a6]">Download size</dt>
                  <dd className="text-white font-medium tabular-nums text-right">2.4 MB</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9aa0a6]">Offered by</dt>
                  <dd className="text-white font-medium text-right">Bynex Trader</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9aa0a6]">API provider</dt>
                  <dd className="text-[#00c88c] font-medium text-right">Deriv API</dd>
                </div>
                {cleanRef && (
                  <div className="flex justify-between gap-4 pt-2 border-t border-white/10">
                    <dt className="text-[#9aa0a6]">Partner invite</dt>
                    <dd className="text-white font-mono text-right">{cleanRef}</dd>
                  </div>
                )}
              </dl>
            </div>
          </aside>
        </div>
      </main>

      <footer className="max-w-5xl mx-auto px-5 sm:px-8 py-8 mt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#9aa0a6]">
        <p>
          Powered by Deriv. Bynex Trader is an independent interface. Trading involves risk of loss · 18+.
        </p>
        <button
          type="button"
          onClick={() => {
            if (isPreview && onClosePreview) {
              onClosePreview();
            } else {
              onEnterTerminal();
            }
          }}
          className="text-white hover:underline underline-offset-4 whitespace-nowrap shrink-0"
        >
          Back to Bynex Trader
        </button>
      </footer>

      {/* Screenshot Lightbox */}
      {lightboxIndex !== null && screenshots[lightboxIndex] && (
        <div
          className="fixed inset-0 z-[340] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="max-w-4xl w-full bg-[#1b1c1f] border border-white/10 rounded-xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">
                  {screenshots[lightboxIndex].title}
                </p>
                <p className="text-xs text-[#9aa0a6] truncate">
                  {screenshots[lightboxIndex].caption}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close screenshot preview"
                onClick={() => setLightboxIndex(null)}
                className="p-2 rounded-full hover:bg-white/10 text-[#bdc1c6] hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={screenshots[lightboxIndex].src}
              alt={screenshots[lightboxIndex].title}
              referrerPolicy="no-referrer"
              className="w-full rounded-lg border border-white/10 max-h-[70vh] object-contain bg-black"
            />
          </div>
        </div>
      )}

      {/* Browser / iOS Guided Install Dialog */}
      {showInstructions && (
        <div
          className="fixed inset-0 z-[340] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowInstructions(false)}
        >
          <div
            className="w-full sm:max-w-md bg-[#1b1c1f] border border-white/10 rounded-t-2xl sm:rounded-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Bynex Trader"
                  className="w-10 h-10 rounded-xl border border-white/10"
                />
                <div>
                  <h3 className="text-base font-bold text-white">Install Bynex Trader</h3>
                  <p className="text-xs text-[#9aa0a6]">
                    {isIOS ? 'iPhone & iPad Safari steps' : 'Browser install steps'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close install steps"
                onClick={() => setShowInstructions(false)}
                className="p-2 rounded-full hover:bg-white/10 text-[#bdc1c6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-3 text-sm text-[#e8eaed]">
                <div className="flex items-start gap-3">
                  <Share2 className="w-5 h-5 text-[#00c88c] shrink-0 mt-0.5" />
                  <span>1. Tap the <strong>Share</strong> icon in your Safari toolbar.</span>
                </div>
                <div className="flex items-start gap-3">
                  <PlusSquare className="w-5 h-5 text-[#00c88c] shrink-0 mt-0.5" />
                  <span>2. Tap <strong>Add to Home Screen</strong>, then confirm <strong>Add</strong>.</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-[#e8eaed]">
                <div className="flex items-start gap-3">
                  <Download className="w-5 h-5 text-[#00c88c] shrink-0 mt-0.5" />
                  <span>1. Click the <strong>Install</strong> icon inside your browser address bar.</span>
                </div>
                <div className="flex items-start gap-3">
                  <MoreVertical className="w-5 h-5 text-[#9aa0a6] shrink-0 mt-0.5" />
                  <span>2. Or open the browser menu and select <strong>Install app</strong> / <strong>Add to Home screen</strong>.</span>
                </div>
              </div>
            )}

            {cleanRef && (
              <p className="text-xs text-[#9aa0a6] border-t border-white/10 pt-3">
                Your invite code <span className="font-mono text-white">{cleanRef}</span> is saved and included in the installed app launch link.
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <a
                href={referralOpenUrl}
                onClick={(e) => {
                  e.preventDefault();
                  setShowInstructions(false);
                  persistReferralAndTrack('pwa_install_page_continue');
                  onEnterTerminal();
                }}
                className="flex-1 py-2.5 px-4 rounded-lg bg-[#01875f] hover:bg-[#00a173] text-sm font-semibold text-white text-center transition-colors"
              >
                Open App Now
              </a>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-sm font-semibold text-white transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

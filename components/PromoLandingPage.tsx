import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { PromoCampaign } from '../src/data/promoCampaigns';

interface PromoLandingPageProps {
  campaign: PromoCampaign;
  referrerId?: string | null;
  onSignup: () => void;
  onLogin: () => void;
  onEnterTerminal: () => void;
  onClosePreview?: () => void;
  isPreview?: boolean;
}

export const PromoLandingPage: React.FC<PromoLandingPageProps> = ({
  campaign,
  referrerId,
  onSignup,
  onLogin,
  onEnterTerminal,
  onClosePreview,
  isPreview = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [leadEmail, setLeadEmail] = useState('');
  const [leadName, setLeadName] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadDone, setLeadDone] = useState(false);
  const [leadError, setLeadError] = useState('');

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = leadEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setLeadError('Please enter a valid email address.');
      return;
    }
    setLeadError('');
    setLeadSubmitting(true);
    try {
      const res = await fetch('/api/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          name: leadName.trim() || undefined,
          consentMarketing: true,
          source: `promo_${campaign.slug}`,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not save your email right now.');
      }
      setLeadDone(true);
      try {
        window.dispatchEvent(new Event('BYNEX_SUBSCRIBER_UPDATED'));
      } catch {
        // ignore
      }
    } catch (err: unknown) {
      setLeadError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setLeadSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07090e] text-[#f8fafc] font-sans selection:bg-red-600/30">
      {/* Preview Banner (only when partner previews inside Refer & Earn) */}
      {isPreview && onClosePreview && (
        <div className="bg-[#0d121b] border-b border-white/10 px-4 sm:px-8 py-2.5 flex items-center justify-between gap-4 sticky top-0 z-50">
          <p className="text-xs text-gray-300 truncate">
            Live Partner Page Preview · <span className="text-white font-semibold">{campaign.name}</span>
            {referrerId ? ` · Referrer: ${referrerId}` : ''}
          </p>
          <button
            type="button"
            onClick={onClosePreview}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close Preview</span>
          </button>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="max-w-6xl mx-auto px-6 py-5 border-b border-white/10 flex items-center justify-between gap-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onEnterTerminal();
          }}
          className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Bynex Trader
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-gray-400">
          <a href="#execution" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Execution
          </a>
          <a href="#highlights" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#register" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
            Get Started
          </a>
          <button
            type="button"
            onClick={onEnterTerminal}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Live Charts
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onSignup}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            style={{ backgroundColor: campaign.accentHex }}
          >
            {campaign.ctaLabel}
          </button>
        </div>
      </header>

      {/* Main Conversion Argument */}
      <main className="max-w-6xl mx-auto px-6 py-12 lg:py-16 space-y-16">
        {/* Split Hero */}
        <section id="execution" className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-semibold text-gray-400 tracking-wide">
                {campaign.kicker}
                {referrerId ? ` · Invited by Partner ${referrerId}` : ''}
              </p>

              <h1
                className="font-bold tracking-tight text-white leading-[1.08]"
                style={{ fontSize: 'clamp(2.15rem, 3.8vw, 3.4rem)', textWrap: 'balance' }}
              >
                {campaign.headline}
              </h1>

              <p className="text-base text-gray-300 leading-relaxed max-w-xl">
                {campaign.subheadline}
              </p>
            </div>

            <div className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onSignup}
                  className="px-6 py-3.5 rounded-lg text-sm font-semibold text-white flex items-center gap-2 transition-transform hover:scale-[1.01] whitespace-nowrap shrink-0"
                  style={{ backgroundColor: campaign.accentHex }}
                >
                  <span>{campaign.ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onLogin}
                  className="px-4 py-3 text-sm font-medium text-gray-300 hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
                >
                  Already have a Deriv account? Sign in
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Official Deriv OAuth 2.0 Registration</span>
                <span aria-hidden="true">·</span>
                <span>{campaign.audienceTag}</span>
                {referrerId && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-gray-300">Ref: {referrerId}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] lg:min-h-[380px] rounded-xl overflow-hidden border border-white/10 bg-[#0d121b]">
              {!imgFailed ? (
                <img
                  src={campaign.imageUrl}
                  alt={campaign.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#0f172a] via-[#0b0e14] to-[#111827]">
                  <p className="text-sm font-semibold text-white">{campaign.name}</p>
                  <p className="text-xs text-gray-400 mt-1">{campaign.kicker}</p>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#07090e]/85 via-transparent to-transparent pointer-events-none" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-xs text-gray-200">
                <span className="font-semibold">{campaign.badgeText}</span>
                <button
                  type="button"
                  onClick={onEnterTerminal}
                  className="flex items-center gap-1 text-gray-200 hover:text-white underline-offset-4 hover:underline"
                >
                  <span>Explore live terminal</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Quantified Proof Strip */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 border-y border-white/10 py-8">
          {campaign.proofMetrics.map((metric) => (
            <div key={metric.label} className="space-y-1">
              <p className="text-2xl sm:text-3xl font-bold text-white tabular-nums">{metric.value}</p>
              <p className="text-sm font-semibold text-gray-200">{metric.label}</p>
              <p className="text-xs text-gray-400">{metric.context}</p>
            </div>
          ))}
        </section>

        {/* Numbered Capabilities Grid */}
        <section id="highlights" className="space-y-8">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold text-gray-400">Platform Architecture</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Built for Fast Analysis, Transparent Risk, and Direct Execution
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {campaign.highlights.map((item) => (
              <div
                key={item.num}
                className="p-6 rounded-xl border border-white/10 bg-[#0d121b] space-y-3"
              >
                <p className="text-xs font-mono font-semibold text-gray-400">{item.num}</p>
                <h3 className="text-lg font-semibold text-white">{item.title}</h3>
                <p className="text-sm text-gray-400 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Lead Capture & Fast Registration Section */}
        <section
          id="register"
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 p-6 sm:p-10 rounded-xl border border-white/10 bg-[#0d121b]"
        >
          <div className="lg:col-span-6 space-y-4">
            <p className="text-xs font-semibold text-gray-400">3-Step Account Onboarding</p>
            <h2 className="text-2xl font-bold tracking-tight text-white">
              Open Your Account and Start Trading in Under Two Minutes
            </h2>
            <ol className="space-y-3 text-sm text-gray-300 pt-2">
              <li className="flex gap-3">
                <span className="font-mono text-gray-400">01.</span>
                <span>Authorize registration via official Deriv OAuth 2.0 to activate your free $10,000 demo wallet.</span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-gray-400">02.</span>
                <span>Create a Real USD or Crypto wallet and check live POI / POA status inside Profile Settings.</span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-gray-400">03.</span>
                <span>Place Rise/Fall or Higher/Lower trades directly on real-time candlestick charts.</span>
              </li>
            </ol>
            <div className="pt-2">
              <button
                type="button"
                onClick={onSignup}
                className="px-6 py-3 rounded-lg text-sm font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                style={{ backgroundColor: campaign.accentHex }}
              >
                <span>{campaign.ctaLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 border-t lg:border-t-0 lg:border-l border-white/10 pt-6 lg:pt-0 lg:pl-8 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-white">Save Your Seat &amp; Receive Market Setup Alerts</h3>
              <p className="text-xs text-gray-400 mt-1">
                Not ready to complete verification right now? Subscribe to receive setup steps and chart strategy notes.
              </p>
            </div>

            {leadDone ? (
              <div className="p-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-emerald-200">
                    You are subscribed for trading setup alerts.
                  </p>
                  <button
                    type="button"
                    onClick={onSignup}
                    className="text-xs font-semibold text-white underline underline-offset-4"
                  >
                    Continue to Deriv Account Registration →
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleLeadSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Full Name (Optional)</label>
                  <input
                    type="text"
                    value={leadName}
                    onChange={(e) => setLeadName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full bg-[#07090e] border border-white/15 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none focus:border-white/40"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={leadEmail}
                    onChange={(e) => setLeadEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-[#07090e] border border-white/15 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none focus:border-white/40"
                  />
                </div>
                {leadError && <p className="text-xs text-red-400">{leadError}</p>}
                <button
                  type="submit"
                  disabled={leadSubmitting}
                  className="w-full py-2.5 px-4 rounded-lg bg-white text-[#07090e] hover:bg-gray-200 font-semibold text-sm transition-colors disabled:opacity-60"
                >
                  {leadSubmitting ? 'Saving...' : 'Send Me Trading Alerts'}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="max-w-6xl mx-auto px-6 py-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-500">
        <p>
          Bynex Trader is an independent interface powered by Deriv API. Financial options and leveraged instruments carry significant risk of loss.
        </p>
        <button
          type="button"
          onClick={onEnterTerminal}
          className="text-gray-300 hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0"
        >
          Open Bynex Terminal
        </button>
      </footer>
    </div>
  );
};

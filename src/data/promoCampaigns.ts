import promoFastExecutionImg from '../assets/images/promo_fast_execution_1798161171537.jpg';
import promoDemoPracticeImg from '../assets/images/promo_demo_practice_1798161173164.jpg';
import promoAiSignalsImg from '../assets/images/promo_ai_signals_1798161173662.jpg';
import promoSyntheticMarketsImg from '../assets/images/promo_synthetic_markets_1798161173747.jpg';
import promoMobileBarrierImg from '../assets/images/promo_mobile_barrier_1798161177597.jpg';
import promoGlobalCashierImg from '../assets/images/promo_global_cashier_1798161178105.jpg';

export interface PromoCampaign {
  slug: string;
  name: string;
  kicker: string;
  headline: string;
  subheadline: string;
  ctaLabel: string;
  imageUrl: string;
  accentHex: string;
  badgeText: string;
  audienceTag: string;
  highlights: Array<{
    num: string;
    title: string;
    description: string;
  }>;
  proofMetrics: Array<{
    value: string;
    label: string;
    context: string;
  }>;
  shareCaption: string;
}

export const PROMO_CAMPAIGNS: PromoCampaign[] = [
  {
    slug: 'fast-execution',
    name: 'Zero-Delay Options Execution',
    kicker: 'Institutional WebSocket Terminal',
    headline: 'Execute Rise, Fall, and Barrier Options on Live Tick Streams',
    subheadline:
      'Connect your Deriv account directly over authenticated WebSocket streams with transparent contract payouts and instant order confirmation.',
    ctaLabel: 'Create Free Trading Account',
    imageUrl: promoFastExecutionImg,
    accentHex: '#ef4444',
    badgeText: 'Direct Deriv Execution',
    audienceTag: 'Active Options Traders',
    highlights: [
      {
        num: '01.',
        title: 'Tick-Level Entry Precision',
        description:
          'Monitor sub-second price updates and live open-contract status without page reloads or delayed quotes.',
      },
      {
        num: '02.',
        title: 'Higher, Lower & Touch Contracts',
        description:
          'Switch seamlessly between Rise/Fall, Higher/Lower barriers, and Touch/No Touch contracts in one execution ticket.',
      },
      {
        num: '03.',
        title: 'Secured via Deriv OAuth 2.0',
        description:
          'Your credentials and funds stay inside Deriv infrastructure while Bynex provides the clean execution workspace.',
      },
    ],
    proofMetrics: [
      { value: '$1.00', label: 'Min Stake Entry', context: 'Accessible digital option sizing' },
      { value: 'Live WS', label: 'Streaming Quotes', context: 'Authenticated Deriv WebSocket feed' },
      { value: 'OAuth 2.0', label: 'PKCE Secured', context: 'Official Deriv login & signup flow' },
    ],
    shareCaption:
      'Trade live Deriv options with real-time tick charts and transparent payouts on Bynex Trader. Open your free account here: {LINK}',
  },
  {
    slug: 'demo-practice',
    name: '$10,000 Free Demo Practice',
    kicker: 'Risk-Free Strategy Onboarding',
    headline: 'Start With $10,000 Virtual Capital Before Going Live',
    subheadline:
      'Practice entries, refine risk sizing, and test chart indicators with refillable virtual funds before activating your Real USD wallet.',
    ctaLabel: 'Claim $10,000 Demo Account',
    imageUrl: promoDemoPracticeImg,
    accentHex: '#10b981',
    badgeText: '$10,000 Virtual Funds',
    audienceTag: 'New & Learning Traders',
    highlights: [
      {
        num: '01.',
        title: 'Instant Virtual Wallet Top-Up',
        description:
          'Practice freely with $10,000 in virtual funds and reset your demo balance anytime in one click.',
      },
      {
        num: '02.',
        title: 'One-Step Real Account Upgrade',
        description:
          'When your strategy is ready, activate a Real USD Deriv account from the header menu without leaving the app.',
      },
      {
        num: '03.',
        title: 'Guided Identity Verification',
        description:
          'Clear KYC status tracking shows exactly when Proof of Identity and Address are verified on Deriv.',
      },
    ],
    proofMetrics: [
      { value: '$10,000', label: 'Demo Balance', context: 'Refillable virtual practice wallet' },
      { value: '1 Click', label: 'Demo Reset', context: 'Instant balance reset while learning' },
      { value: '100%', label: 'Free Registration', context: 'No deposit required to start testing' },
    ],
    shareCaption:
      'Practice trading options with $10,000 in free virtual funds using live charts and indicators. Register free in 60 seconds: {LINK}',
  },
  {
    slug: 'ai-signals',
    name: 'Technical Indicators & AI Analysis',
    kicker: 'Automated Chart Diagnostics',
    headline: 'Combine RSI, MACD, Bollinger Bands & Automated Market Scans',
    subheadline:
      'Read momentum shifts, volatility squeezes, and multi-indicator confluence directly inside your candlestick workspace.',
    ctaLabel: 'Launch Smart Chart Workspace',
    imageUrl: promoAiSignalsImg,
    accentHex: '#f59e0b',
    badgeText: 'Multi-Indicator Suite',
    audienceTag: 'Technical Chartists',
    highlights: [
      {
        num: '01.',
        title: 'Full Drawing & Indicator Toolkit',
        description:
          'Plot trendlines, Fibonacci retracements, support/resistance channels, EMA, RSI, and MACD right on the chart.',
      },
      {
        num: '02.',
        title: 'On-Demand Signal Analysis',
        description:
          'Evaluate real candlestick structures across 1m to 1d timeframes for clear bullish or bearish bias.',
      },
      {
        num: '03.',
        title: 'Saved Chart Templates',
        description:
          'Switch layouts and save indicator presets so your technical workspace stays consistent every session.',
      },
    ],
    proofMetrics: [
      { value: '15+', label: 'Indicators & Tools', context: 'Built-in overlays and oscillators' },
      { value: '6 TF', label: 'Chart Timeframes', context: 'From 1-minute scalps to daily swings' },
      { value: 'Real-Time', label: 'Canvas Engine', context: 'Responsive desktop & mobile charting' },
    ],
    shareCaption:
      'Scan real market trends with built-in technical indicators and automated candlestick analysis on Bynex Trader: {LINK}',
  },
  {
    slug: 'synthetic-247',
    name: '24/7 Volatility & Synthetic Indices',
    kicker: 'Round-the-Clock Market Access',
    headline: 'Trade Synthetic Volatility Indices 24/7 — Including Weekends',
    subheadline:
      'Never wait for Wall Street or London market opens. Access continuous Volatility 100 (1s), Crash/Boom, and Forex pairs anytime.',
    ctaLabel: 'Start Trading 24/7 Markets',
    imageUrl: promoSyntheticMarketsImg,
    accentHex: '#3b82f6',
    badgeText: 'Open 24/7 · Weekends',
    audienceTag: 'Weekend & Part-Time Traders',
    highlights: [
      {
        num: '01.',
        title: 'Markets Never Close',
        description:
          'Synthetic Volatility indices generate continuous price action Saturday, Sunday, and global holidays.',
      },
      {
        num: '02.',
        title: 'Consistent Volatility Profiles',
        description:
          'Pick markets tailored to your pace—from steady Volatility 10 to fast-moving Volatility 100 (1s).',
      },
      {
        num: '03.',
        title: 'Forex, Gold & Crypto Ready',
        description:
          'Trade major FX pairs, commodities, and stock indices alongside synthetic markets from one unified ticket.',
      },
    ],
    proofMetrics: [
      { value: '24/7', label: 'Market Uptime', context: 'Continuous synthetic volatility action' },
      { value: '1s Ticks', label: 'High-Frequency', context: 'Volatility 100 (1s) & Jump indices' },
      { value: 'Multi-Asset', label: 'Global Markets', context: 'Synthetics, FX & commodities' },
    ],
    shareCaption:
      'Trade Volatility 100 (1s) and global markets 24/7 — even on weekends! Open your Deriv-powered account free: {LINK}',
  },
  {
    slug: 'mobile-barrier',
    name: 'Drag-to-Set Chart Barriers',
    kicker: 'Visual Barrier Calibration',
    headline: 'Drag Target Barriers Directly on the Chart With Your Hand',
    subheadline:
      'Adjust Higher/Lower and Touch/No Touch strike offsets visually on mouse or touch screens while watching live payout updates.',
    ctaLabel: 'Try Visual Barrier Trading',
    imageUrl: promoMobileBarrierImg,
    accentHex: '#f97316',
    badgeText: 'Touch & Desktop Ready',
    audienceTag: 'Mobile & Barrier Traders',
    highlights: [
      {
        num: '01.',
        title: 'Hand-Draggable Barrier Line',
        description:
          'Pull the amber target line straight to your support or resistance level and watch Barrier Offset update live.',
      },
      {
        num: '02.',
        title: 'Mobile-First Ergonomics',
        description:
          'Dedicated mobile chart view with full drawing controls, quick stake buttons, and in-app trade alerts.',
      },
      {
        num: '03.',
        title: 'Known Maximum Risk',
        description:
          'See exact contract cost and projected return before placing every option trade.',
      },
    ],
    proofMetrics: [
      { value: 'Touch', label: 'Hand Calibration', context: 'Drag target barriers directly on chart' },
      { value: 'Instant', label: 'Offset Sync', context: 'Live Deriv proposal pricing per drag' },
      { value: 'Any Device', label: 'Responsive Desk', context: 'Seamless desktop & phone terminal' },
    ],
    shareCaption:
      'Set option barriers just by dragging the price line on your chart! Try Bynex Trader on desktop or phone: {LINK}',
  },
  {
    slug: 'global-cashier',
    name: 'Multi-Currency Wallets & P2P',
    kicker: 'Deriv Cashier & Wallet Suite',
    headline: 'Fund With USD, Crypto Wallets & Deriv P2P From One Cashier',
    subheadline:
      'Create multi-currency Deriv accounts, inspect live deposit/withdrawal channels, and access verified P2P currency exchange.',
    ctaLabel: 'Open Your Deriv Wallet',
    imageUrl: promoGlobalCashierImg,
    accentHex: '#14b8a6',
    badgeText: 'USD · USDC · BTC · P2P',
    audienceTag: 'Crypto & Global Traders',
    highlights: [
      {
        num: '01.',
        title: 'Official Deriv Wallet Integrations',
        description:
          'Add USD, USDC, USDT, BTC, or ETH wallets supported under your Deriv account profile.',
      },
      {
        num: '02.',
        title: 'Deriv P2P Marketplace Access',
        description:
          'Exchange funds directly with verified peers using local payment methods supported on Deriv P2P.',
      },
      {
        num: '03.',
        title: 'In-App KYC & Readiness Checks',
        description:
          'Check live POI and POA verification badges right inside Profile Settings without guessing account limits.',
      },
    ],
    proofMetrics: [
      { value: 'USD & Crypto', label: 'Wallet Options', context: 'Supported Deriv account currencies' },
      { value: 'Deriv P2P', label: 'Peer Exchange', context: 'Integrated P2P order workflow' },
      { value: 'POI / POA', label: 'Live Status', context: 'Real-time KYC check inside profile' },
    ],
    shareCaption:
      'Trade with USD or Crypto wallets, integrated Deriv P2P, and fast account setup on Bynex Trader. Join via my link: {LINK}',
  },
];

export const getPromoCampaignBySlug = (slug: string | null | undefined): PromoCampaign | null => {
  if (!slug) return null;
  const normalized = slug.trim().toLowerCase();
  return PROMO_CAMPAIGNS.find((c) => c.slug === normalized) || null;
};

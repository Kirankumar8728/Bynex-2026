import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, FileText, ShieldAlert, X } from 'lucide-react';

const INDIA_CONSENT_KEY = 'bynex_india_consent_accepted';
const INDIA_CONSENT_META_KEY = 'bynex_india_consent_meta';

export const detectIndianBrowserSignals = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').toLowerCase();
    if (tz === 'asia/kolkata' || tz === 'asia/calcutta') {
      return true;
    }
    const lang = (window.navigator.language || '').toLowerCase();
    if (lang.endsWith('-in')) {
      return true;
    }
  } catch {
    // ignore browser detection errors
  }
  return false;
};

export const hasAcceptedIndiaConsent = (accountId?: string | null): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem(INDIA_CONSENT_KEY) === '1') {
      return true;
    }
    if (accountId && localStorage.getItem(`${INDIA_CONSENT_KEY}_${accountId}`) === '1') {
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
};

export const persistIndiaConsent = (accountId?: string | null, source: string = 'signup_modal') => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(INDIA_CONSENT_KEY, '1');
    if (accountId) {
      localStorage.setItem(`${INDIA_CONSENT_KEY}_${accountId}`, '1');
    }
    localStorage.setItem(
      INDIA_CONSENT_META_KEY,
      JSON.stringify({
        accepted: true,
        acceptedAt: new Date().toISOString(),
        accountId: accountId || null,
        source,
      })
    );
  } catch {
    // ignore storage errors
  }
};

interface IndiaConsentModalProps {
  isOpen: boolean;
  mode: 'pre_signup' | 'post_signup';
  accountId?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  onOpenTerms?: () => void;
}

export const IndiaConsentModal: React.FC<IndiaConsentModalProps> = ({
  isOpen,
  mode,
  accountId,
  onConfirm,
  onCancel,
  onOpenTerms,
}) => {
  const [checkedTermsAndLoss, setCheckedTermsAndLoss] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCheckedTermsAndLoss(false);
    }
  }, [isOpen]);

  const handleConfirm = () => {
    if (!checkedTermsAndLoss) return;
    persistIndiaConsent(accountId, mode);
    onConfirm();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/85 backdrop-blur-md z-[360] flex items-center justify-center p-4"
          onClick={mode === 'pre_signup' ? onCancel : undefined}
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 14 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 14 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#141922] border border-red-500/35 rounded-3xl p-6 space-y-4 shadow-2xl relative overflow-hidden"
          >
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-red-500 via-amber-400 to-red-600" />

            {mode === 'pre_signup' && (
              <button
                type="button"
                onClick={onCancel}
                aria-label="Close consent dialog"
                className="absolute top-4 right-4 p-2 bg-white/5 hover:bg-white/10 rounded-full text-gray-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            <div className="flex items-center gap-3 pr-8">
              <div className="w-11 h-11 rounded-2xl bg-red-600/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[9px] font-black uppercase tracking-wider">
                  India User Notice &amp; Consent
                </span>
                <h3 className="text-base sm:text-lg font-black text-white uppercase italic mt-0.5 leading-tight">
                  Terms &amp; Risk Acknowledgment
                </h3>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#0b0e14] border border-white/10 space-y-2 text-xs text-gray-300 leading-relaxed">
              <p>
                <strong className="text-white">Independent Trading Interface:</strong> Bynex Trader is an independent third-party interface connected to Deriv&apos;s API. We do not handle trading deposits or withdrawals, and we do not provide financial advice.
              </p>
              <p className="text-red-300 font-semibold">
                No Responsibility for Any Loss: Financial and options trading carries high risk of capital loss. Bynex Trader and its operators are NOT responsible or liable for any trading loss, financial loss, or market outcome.
              </p>
              <p>
                By continuing, you confirm that you accept full responsibility for your trading decisions, local regulatory compliance, and all platform Terms &amp; Conditions.
              </p>
            </div>

            {onOpenTerms && (
              <button
                type="button"
                onClick={onOpenTerms}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-cyan-400 hover:text-cyan-300 underline underline-offset-2"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>View Full Terms &amp; Conditions</span>
              </button>
            )}

            <label className="flex items-start gap-2.5 cursor-pointer bg-white/[0.03] border border-white/15 hover:border-white/25 rounded-xl p-3 transition-colors">
              <input
                type="checkbox"
                checked={checkedTermsAndLoss}
                onChange={(e) => setCheckedTermsAndLoss(e.target.checked)}
                className="mt-0.5 accent-red-600 rounded shrink-0"
              />
              <span className="text-[11px] text-gray-200 leading-snug font-medium">
                I have read and agree to the <strong>Terms &amp; Conditions</strong>, and I expressly acknowledge that Bynex Trader is <strong>not responsible for any financial or trading loss</strong>.
              </span>
            </label>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={!checkedTermsAndLoss}
                onClick={handleConfirm}
                className="w-full py-3.5 px-4 bg-red-600 hover:bg-red-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-red-600/20 transition-all flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {mode === 'pre_signup' ? 'Accept & Continue to Sign Up' : 'I Agree & Continue'}
                </span>
              </button>

              <button
                type="button"
                onClick={onCancel}
                className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-2xl font-bold text-xs uppercase tracking-wider transition-colors"
              >
                {mode === 'pre_signup' ? 'Cancel' : 'Sign Out'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

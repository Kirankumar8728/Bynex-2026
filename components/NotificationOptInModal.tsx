import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, CheckCircle2, Loader2, ShieldCheck, Sparkles, TrendingUp, X } from 'lucide-react';
import { useNotifications } from '../contexts/NotificationContext';

const PUSH_PROMPT_DISMISSED_KEY = 'bynex_push_prompt_dismissed';

interface NotificationOptInModalProps {
  isBlocked: boolean;
  onVisibilityChange?: (isOpen: boolean) => void;
  onSubscribed?: () => void;
}

export const NotificationOptInModal: React.FC<NotificationOptInModalProps> = ({
  isBlocked,
  onVisibilityChange,
  onSubscribed,
}) => {
  const { isPushSubscribed, isSubscribing, subscribeToPush } = useNotifications();
  const [isOpen, setIsOpen] = useState(false);
  const [justSubscribed, setJustSubscribed] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    onVisibilityChange?.(isOpen);
  }, [isOpen, onVisibilityChange]);

  useEffect(() => {
    if (isPushSubscribed) {
      if (!justSubscribed) {
        setIsOpen(false);
      }
      return;
    }

    if (isBlocked || isOpen) {
      return;
    }

    if (typeof window !== 'undefined') {
      try {
        if (sessionStorage.getItem(PUSH_PROMPT_DISMISSED_KEY) === '1') {
          return;
        }
      } catch {
        // ignore storage errors
      }
    }

    const timer = setTimeout(() => {
      setIsOpen(true);
    }, 5000);

    return () => clearTimeout(timer);
  }, [isPushSubscribed, isBlocked, isOpen, justSubscribed]);

  const handleClose = () => {
    setIsOpen(false);
    setJustSubscribed(false);
    setErrorMsg(null);
    if (!isPushSubscribed && typeof window !== 'undefined') {
      try {
        sessionStorage.setItem(PUSH_PROMPT_DISMISSED_KEY, '1');
      } catch {
        // ignore storage errors
      }
    }
  };

  const handleSubscribe = async () => {
    setErrorMsg(null);
    const ok = await subscribeToPush();
    if (ok) {
      setJustSubscribed(true);
      onSubscribed?.();
      setTimeout(() => {
        setIsOpen(false);
        setJustSubscribed(false);
      }, 1300);
      return;
    }
    setErrorMsg('Could not enable notifications right now. Please try again.');
  };

  if (isPushSubscribed && !justSubscribed) {
    return null;
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[335] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={handleClose}
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 20 }}
            transition={{ type: 'spring', damping: 24, stiffness: 260 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-[#141922] border border-white/10 rounded-t-[2rem] sm:rounded-3xl p-6 space-y-5 shadow-2xl relative overflow-hidden"
          >
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-red-500 to-emerald-400" />
            <div className="w-10 h-1 bg-white/15 rounded-full mx-auto sm:hidden -mt-1 mb-1" />

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close notification subscription popup"
              className="absolute top-4 right-4 p-2 bg-white/5 hover:bg-white/10 rounded-full text-gray-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            {justSubscribed ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-black text-white uppercase italic">
                  Notifications Enabled
                </h3>
                <p className="text-xs text-gray-300">
                  You will now receive live trade signals, payout updates, and account alerts.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3.5 pr-8">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                    <BellRing className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[9px] font-black uppercase tracking-wider">
                      <Sparkles className="w-2.5 h-2.5" />
                      Instant Trade Alerts
                    </span>
                    <h3 className="text-lg font-black text-white italic uppercase mt-1 leading-tight">
                      Subscribe to Notifications
                    </h3>
                  </div>
                </div>

                <p className="text-xs text-gray-300 leading-relaxed">
                  Stay ahead of fast-moving Deriv markets with instant notifications for contract settlements, referral payouts, and platform announcements.
                </p>

                <div className="bg-[#0b0f17] border border-white/10 rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2.5 text-xs text-gray-200">
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                      <TrendingUp className="w-3.5 h-3.5" />
                    </div>
                    <span>Real-time market signals &amp; contract outcome alerts</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs text-gray-200">
                    <div className="w-7 h-7 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                    </div>
                    <span>Important cashier, verification &amp; payout notices</span>
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-xs font-bold text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                    {errorMsg}
                  </p>
                )}

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSubscribe()}
                    disabled={isSubscribing}
                    className="w-full py-3.5 px-4 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-red-600/25 transition-all flex items-center justify-center gap-2"
                  >
                    {isSubscribing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <BellRing className="w-4 h-4" />
                    )}
                    <span>{isSubscribing ? 'Subscribing...' : 'Subscribe to Notifications'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleClose}
                    className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-2xl font-bold text-xs uppercase tracking-wider transition-colors"
                  >
                    Maybe Later
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

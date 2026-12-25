import React, { useState, useEffect } from 'react';
import { Mail, X, CheckCircle2, ShieldCheck, BellRing, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface EmailOptInModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultEmail?: string;
  userId?: string;
  onSubscribed?: (email: string) => void;
}

export const EmailOptInModal: React.FC<EmailOptInModalProps> = ({
  isOpen,
  onClose,
  defaultEmail = '',
  userId,
  onSubscribed,
}) => {
  const [email, setEmail] = useState(defaultEmail);
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (defaultEmail && !email) {
      setEmail(defaultEmail);
    }
  }, [defaultEmail, email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!consent) {
      setError('Please tick the opt-in consent box before subscribing.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmedEmail,
          name: name.trim() || undefined,
          userId: userId || undefined,
          consentMarketing: true,
          source: 'popup',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Could not save subscription.');
      }

      localStorage.setItem('bynex_email_optin_done', trimmedEmail);
      window.dispatchEvent(new Event('BYNEX_SUBSCRIBER_UPDATED'));
      setSuccessMsg('Subscribed! You will receive trading updates and alerts.');
      onSubscribed?.(trimmedEmail);
      setTimeout(() => {
        onClose();
        setSuccessMsg(null);
      }, 1400);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Subscription failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[350] flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#141922] border border-white/10 rounded-3xl p-6 space-y-5 shadow-2xl relative"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close email subscription popup"
              className="absolute top-4 right-4 p-2 bg-white/5 hover:bg-white/10 rounded-full text-gray-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-red-600/15 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                  Market &amp; Platform Alerts
                </span>
                <h3 className="text-lg font-black text-white leading-tight">
                  Get Bynex Trader Updates
                </h3>
              </div>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Receive market briefings, referral payout updates, and new Deriv wallet notifications directly to your inbox.
            </p>

            {successMsg ? (
              <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center gap-3 text-emerald-300 text-xs font-bold">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>{successMsg}</span>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="trader@example.com"
                    className="w-full bg-[#0b0e14] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-gray-600 outline-none focus:border-red-500/60"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-1.5">
                    Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    maxLength={80}
                    className="w-full bg-[#0b0e14] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-gray-600 outline-none focus:border-red-500/60"
                  />
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer bg-white/[0.03] border border-white/10 rounded-xl p-3">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                    className="mt-0.5 accent-red-600 rounded"
                  />
                  <span className="text-[11px] text-gray-300 leading-snug">
                    I explicitly consent to receive email updates and alerts from Bynex Trader (an independent third-party Deriv API interface). Unsubscribe anytime.
                  </span>
                </label>

                {error && (
                  <p className="text-xs font-bold text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-3 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}
                    <span>{submitting ? 'Saving...' : 'Subscribe Now'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-3 bg-white/5 hover:bg-white/10 text-gray-300 rounded-xl font-bold text-xs uppercase transition-colors"
                  >
                    Later
                  </button>
                </div>

                <div className="flex items-center justify-center gap-1.5 text-[10px] text-gray-500 pt-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Zero spam policy • Your email is never sold or shared</span>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  MoreVertical,
  PlusSquare,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface PWAInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isInIframe: boolean;
  isInstalling: boolean;
  onInstall: () => Promise<boolean>;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  isOpen,
  onClose,
  isInstallable,
  isInstalled,
  isIOS,
  isInIframe,
  isInstalling,
  onInstall,
}) => {
  const [justInstalled, setJustInstalled] = React.useState(false);

  const handleInstallClick = async () => {
    const accepted = await onInstall();
    if (accepted) {
      setJustInstalled(true);
      setTimeout(() => {
        onClose();
      }, 1400);
    }
  };

  if (isInstalled && !justInstalled) {
    return null;
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/85 backdrop-blur-md z-[320] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 24 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 24 }}
            transition={{ type: 'spring', damping: 24, stiffness: 260 }}
            className="w-full sm:max-w-md bg-[#141922] border border-white/10 rounded-t-[2rem] sm:rounded-3xl p-6 space-y-5 shadow-2xl relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top accent bar */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-red-500 via-emerald-400 to-cyan-500" />
            <div className="w-10 h-1 bg-white/15 rounded-full mx-auto sm:hidden -mt-1 mb-1" />

            <button
              type="button"
              onClick={onClose}
              aria-label="Close app installer"
              className="absolute top-4 right-4 p-2 bg-white/5 hover:bg-white/10 rounded-full text-gray-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            {justInstalled ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-black text-white uppercase italic">
                  Bynex App Installed
                </h3>
                <p className="text-xs text-gray-300">
                  Launch Bynex Trader anytime directly from your home screen or desktop apps.
                </p>
              </div>
            ) : (
              <>
                {/* App Header */}
                <div className="flex items-center gap-3.5 pr-8">
                  <img
                    src="/pwa-192x192.png"
                    alt="Bynex Trader App Icon"
                    className="w-14 h-14 rounded-2xl border border-white/15 shadow-lg shrink-0 object-cover"
                  />
                  <div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[9px] font-black uppercase tracking-wider">
                      <Sparkles className="w-2.5 h-2.5" />
                      Install Web App
                    </span>
                    <h3 className="text-lg font-black text-white italic uppercase mt-1 leading-tight">
                      Install Bynex Trader
                    </h3>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      Get the full standalone app experience on your device
                    </p>
                  </div>
                </div>

                {/* Highlights */}
                <div className="bg-[#0b0f17] border border-white/10 rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2.5 text-xs text-gray-200">
                    <div className="w-7 h-7 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 shrink-0">
                      <Zap className="w-3.5 h-3.5" />
                    </div>
                    <span>1-tap launch with full-screen charts and zero browser bars</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs text-gray-200">
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                      <Smartphone className="w-3.5 h-3.5" />
                    </div>
                    <span>Instant loading with cached terminal assets</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs text-gray-200">
                    <div className="w-7 h-7 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                    </div>
                    <span>Secure Deriv OAuth session &amp; instant trade alerts</span>
                  </div>
                </div>

                {/* Browser-Specific Install Controls */}
                {isInstallable ? (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => void handleInstallClick()}
                      disabled={isInstalling}
                      className="w-full py-3.5 px-4 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-red-600/25 transition-all flex items-center justify-center gap-2"
                    >
                      {isInstalling ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>{isInstalling ? 'Opening Installer...' : 'Install Bynex App Now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-2xl font-bold text-xs uppercase tracking-wider transition-colors"
                    >
                      Maybe Later
                    </button>
                  </div>
                ) : isIOS ? (
                  <div className="space-y-3">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5 space-y-2.5 text-xs text-gray-200">
                      <p className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                        Install on iPhone / iPad (Safari)
                      </p>
                      <div className="flex items-center gap-2.5">
                        <Share2 className="w-4 h-4 text-cyan-400 shrink-0" />
                        <span>
                          1. Tap the <strong>Share</strong> icon in your Safari toolbar.
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <PlusSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                          2. Scroll down and tap <strong>Add to Home Screen</strong>.
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-red-400 shrink-0" />
                        <span>
                          3. Tap <strong>Add</strong> in the top-right corner to install.
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full py-3 bg-red-600 hover:bg-red-500 text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-colors"
                    >
                      Got It
                    </button>
                  </div>
                ) : isInIframe ? (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2.5 leading-relaxed">
                      Browser security restricts app installation inside embedded previews. Open Bynex Trader in your main browser tab to install in 1 tap.
                    </p>
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 px-4 bg-red-600 hover:bg-red-500 text-white rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg shadow-red-600/25 transition-all flex items-center justify-center gap-2"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Open in Browser to Install</span>
                    </a>
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white rounded-2xl font-bold text-xs uppercase tracking-wider transition-colors"
                    >
                      Continue in Web
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-3.5 space-y-2 text-xs text-gray-200">
                      <p className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                        Quick Browser Install Steps
                      </p>
                      <div className="flex items-start gap-2.5">
                        <Download className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>
                          Look for the <strong>Install Bynex Trader</strong> icon on the right side of your address bar.
                        </span>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <MoreVertical className="w-4 h-4 text-gray-400 shrink-0 mt-0.5" />
                        <span>
                          Or open your browser menu and select <strong>Install app</strong> / <strong>Add to Home screen</strong>.
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full py-3 bg-white/10 hover:bg-white/15 text-white rounded-2xl font-black text-xs uppercase tracking-wider transition-colors"
                    >
                      Got It
                    </button>
                  </div>
                )}
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface PWAInstallButtonProps {
  isInstalled: boolean;
  isInstallable: boolean;
  onOpenInstaller: () => void;
  onDirectInstall: () => Promise<boolean>;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  isInstalled,
  isInstallable,
  onOpenInstaller,
  onDirectInstall,
  compact = false,
}) => {
  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void onDirectInstall();
    } else {
      onOpenInstaller();
    }
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleClick}
        title="Install Bynex App"
        className="px-2 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 rounded-xl text-[9px] font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1 active:scale-95 transition-all shrink-0"
      >
        <Download className="w-3 h-3" />
        <span>App</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[10px] font-black uppercase tracking-wider transition-all shrink-0"
      title="Install Bynex Trader App"
    >
      <Download className="w-3.5 h-3.5" />
      <span>Install App</span>
    </button>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-16 md:bottom-4 left-4 z-[350] flex items-center gap-2 rounded-xl bg-amber-500 text-black px-3 py-1.5 text-xs font-black uppercase tracking-wider shadow-xl">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode — Cached Shell Active</span>
    </div>
  );
};

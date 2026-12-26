import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Capture beforeinstallprompt globally in case the browser fires it before React mounts
let capturedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(ev: BeforeInstallPromptEvent | null) => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturedDeferredPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((cb) => cb(capturedDeferredPrompt));
  });

  window.addEventListener('appinstalled', () => {
    capturedDeferredPrompt = null;
    try {
      localStorage.setItem('bynex_pwa_installed', '1');
    } catch {
      // ignore storage errors
    }
    promptListeners.forEach((cb) => cb(null));
  });
}

const detectStandalone = (): boolean => {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as unknown as { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    nav.standalone === true
  );
};

const detectIOS = (): boolean => {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isTouchMac = window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return /iphone|ipad|ipod/.test(ua) || isTouchMac;
};

const detectInIframe = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => capturedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandalone());
  const [isIOS] = useState<boolean>(() => detectIOS());
  const [isInIframe] = useState<boolean>(() => detectInIframe());
  const [isInstalling, setIsInstalling] = useState<boolean>(false);
  const [installResult, setInstallResult] = useState<'accepted' | 'dismissed' | null>(null);

  useEffect(() => {
    const standalone = detectStandalone();
    setIsInstalled(standalone);
    if (standalone) {
      try {
        localStorage.setItem('bynex_pwa_installed', '1');
      } catch {
        // ignore
      }
    }

    // Best-effort check for already installed Chromium PWA via getInstalledRelatedApps
    const navWithRelated = window.navigator as unknown as {
      getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; url?: string; id?: string }>>;
    };
    if (!standalone && typeof navWithRelated.getInstalledRelatedApps === 'function') {
      navWithRelated
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            setIsInstalled(true);
            try {
              localStorage.setItem('bynex_pwa_installed', '1');
            } catch {
              // ignore
            }
          }
        })
        .catch(() => {
          // ignore unsupported browser errors
        });
    }

    const handlePromptUpdate = (ev: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(ev);
    };
    promptListeners.add(handlePromptUpdate);

    const handleAppInstalled = () => {
      capturedDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setInstallResult('accepted');
      try {
        localStorage.setItem('bynex_pwa_installed', '1');
      } catch {
        // ignore
      }
    };

    const standaloneMql = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
      }
    };

    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneMql.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      promptListeners.delete(handlePromptUpdate);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneMql.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  const install = useCallback(async (): Promise<boolean> => {
    const promptEvent = deferredPrompt || capturedDeferredPrompt;
    if (!promptEvent) return false;
    setIsInstalling(true);
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      setInstallResult(outcome);
      if (outcome === 'accepted') {
        capturedDeferredPrompt = null;
        setDeferredPrompt(null);
        setIsInstalled(true);
        try {
          localStorage.setItem('bynex_pwa_installed', '1');
        } catch {
          // ignore
        }
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setIsInstalling(false);
    }
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt || capturedDeferredPrompt),
    isInstalled,
    isIOS,
    isInIframe,
    isInstalling,
    installResult,
    install,
  };
}

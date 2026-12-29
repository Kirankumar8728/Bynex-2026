import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const PWA_INSTALLED_KEY = 'bynex_pwa_installed';

const readPersistedInstalled = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(PWA_INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
};

const writePersistedInstalled = (installed: boolean) => {
  if (typeof window === 'undefined') return;
  try {
    if (installed) {
      localStorage.setItem(PWA_INSTALLED_KEY, '1');
    } else {
      localStorage.removeItem(PWA_INSTALLED_KEY);
    }
  } catch {
    // ignore storage errors
  }
};

// Capture beforeinstallprompt globally in case the browser fires it before React mounts
let capturedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<(ev: BeforeInstallPromptEvent | null) => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturedDeferredPrompt = e as BeforeInstallPromptEvent;
    // Chromium only fires beforeinstallprompt when the PWA is NOT currently installed
    writePersistedInstalled(false);
    promptListeners.forEach((cb) => cb(capturedDeferredPrompt));
  });

  window.addEventListener('appinstalled', () => {
    capturedDeferredPrompt = null;
    writePersistedInstalled(true);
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
  const [isInstalled, setIsInstalled] = useState<boolean>(
    () => detectStandalone() || (!capturedDeferredPrompt && readPersistedInstalled())
  );
  const [isIOS] = useState<boolean>(() => detectIOS());
  const [isInIframe] = useState<boolean>(() => detectInIframe());
  const [isInstalling, setIsInstalling] = useState<boolean>(false);
  const [installResult, setInstallResult] = useState<'accepted' | 'dismissed' | null>(null);

  useEffect(() => {
    const standalone = detectStandalone();
    if (standalone) {
      writePersistedInstalled(true);
      setIsInstalled(true);
    } else if (capturedDeferredPrompt) {
      setIsInstalled(false);
    } else if (readPersistedInstalled()) {
      setIsInstalled(true);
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
            writePersistedInstalled(true);
            setIsInstalled(true);
          }
        })
        .catch(() => {
          // ignore unsupported browser errors
        });
    }

    const handlePromptUpdate = (ev: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(ev);
      if (ev) {
        setIsInstalled(false);
      }
    };
    promptListeners.add(handlePromptUpdate);

    const handleAppInstalled = () => {
      capturedDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setInstallResult('accepted');
      writePersistedInstalled(true);
    };

    const standaloneMql = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        writePersistedInstalled(true);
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

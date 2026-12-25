import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Check, ExternalLink, Sparkles, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

export interface BroadcastNotification {
  id: string;
  title: string;
  body: string;
  url: string | null;
  targetSegment: string;
  sentBy?: string;
  createdAt: string;
}

interface NotificationContextValue {
  notifications: BroadcastNotification[];
  unreadCount: number;
  isPushSubscribed: boolean;
  isSubscribing: boolean;
  browserPerm: NotificationPermission;
  activeToast: BroadcastNotification | null;
  dismissToast: () => void;
  markAllRead: () => void;
  subscribeToPush: () => Promise<boolean>;
  unsubscribeFromPush: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

const CLIENT_TOKEN_KEY = 'bynex_push_client_token';
const PUSH_SUB_KEY = 'bynex_push_subscribed';
const SEEN_AT_KEY = 'bynex_notif_seen_at';
const DISMISSED_TOASTS_KEY = 'bynex_dismissed_notif_toasts';

const getOrCreateClientToken = (): string => {
  if (typeof window === 'undefined') return 'ssr_client';
  const existing = localStorage.getItem(CLIENT_TOKEN_KEY);
  if (existing && existing.trim().length >= 8) return existing.trim();
  const generated = `cli_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  localStorage.setItem(CLIENT_TOKEN_KEY, generated);
  return generated;
};

export const isSafeNotificationUrl = (raw?: string | null): string | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
};

const getDismissedToastIds = (): Set<string> => {
  try {
    const raw = sessionStorage.getItem(DISMISSED_TOASTS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
};

const rememberDismissedToastId = (id: string) => {
  try {
    const set = getDismissedToastIds();
    set.add(id);
    sessionStorage.setItem(DISMISSED_TOASTS_KEY, JSON.stringify(Array.from(set).slice(-40)));
  } catch {
    // ignore storage limits
  }
};

interface NotificationProviderProps {
  children: React.ReactNode;
  userId?: string | null;
  isRealTrader?: boolean;
  isAdminRoute?: boolean;
}

export const NotificationProvider: React.FC<NotificationProviderProps> = ({
  children,
  userId = null,
  isRealTrader = false,
  isAdminRoute = false,
}) => {
  const [notifications, setNotifications] = useState<BroadcastNotification[]>([]);
  const [activeToast, setActiveToast] = useState<BroadcastNotification | null>(null);
  const [isSubscribing, setIsSubscribing] = useState(false);

  const [lastSeenAt, setLastSeenAt] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    const saved = localStorage.getItem(SEEN_AT_KEY);
    return saved ? Number(saved) || 0 : 0;
  });

  const [isPushSubscribed, setIsPushSubscribed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(PUSH_SUB_KEY) === '1';
  });

  const [isEmailSubscribed, setIsEmailSubscribed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(localStorage.getItem('bynex_email_optin_done'));
  });

  const [browserPerm, setBrowserPerm] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );

  const knownIdsRef = useRef<Set<string>>(new Set());
  const firstLoadRef = useRef(true);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const effectiveIsSubscriber = isPushSubscribed || isEmailSubscribed;

  const showInAppToast = useCallback((item: BroadcastNotification) => {
    if (isAdminRoute) return;
    if (getDismissedToastIds().has(item.id)) return;
    setActiveToast(item);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setActiveToast((curr) => (curr?.id === item.id ? null : curr));
    }, 10000);
  }, [isAdminRoute]);

  const dismissToast = useCallback(() => {
    if (activeToast) {
      rememberDismissedToastId(activeToast.id);
    }
    setActiveToast(null);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, [activeToast]);

  const refreshNotifications = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        t: String(Date.now()),
        isReal: isRealTrader ? '1' : '0',
        isSubscriber: effectiveIsSubscriber ? '1' : '0',
      });
      const res = await fetch(`/api/notifications?${qs.toString()}`, {
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data?.notifications)) return;
      const items = data.notifications as BroadcastNotification[];

      if (!firstLoadRef.current) {
        const newlyArrived = items.filter((item) => !knownIdsRef.current.has(item.id));
        if (newlyArrived.length > 0) {
          showInAppToast(newlyArrived[0]);
          if (browserPerm === 'granted' && typeof Notification !== 'undefined') {
            for (const item of newlyArrived) {
              try {
                new Notification(item.title, {
                  body: item.body,
                  icon: '/app-icon.svg',
                });
              } catch {
                // ignore browser Notification runtime limitations inside iframes
              }
            }
          }
        }
      } else if (items.length > 0) {
        // On initial load, surface an unread notification published within the last 2 minutes
        const latest = items[0];
        const createdMs = Date.parse(latest.createdAt);
        const recentThreshold = Date.now() - 2 * 60 * 1000;
        if (Number.isFinite(createdMs) && createdMs > lastSeenAt && createdMs >= recentThreshold) {
          showInAppToast(latest);
        }
      }

      knownIdsRef.current = new Set(items.map((n) => n.id));
      firstLoadRef.current = false;
      setNotifications(items);
    } catch {
      // ignore transient network errors
    }
  }, [browserPerm, effectiveIsSubscriber, isRealTrader, lastSeenAt, showInAppToast]);

  // Sync subscription state when email subscription changes
  useEffect(() => {
    const syncSubscriberFlag = () => {
      setIsEmailSubscribed(Boolean(localStorage.getItem('bynex_email_optin_done')));
      void refreshNotifications();
    };
    window.addEventListener('BYNEX_SUBSCRIBER_UPDATED', syncSubscriberFlag);
    window.addEventListener('BYNEX_NOTIFICATION_PUBLISHED', syncSubscriberFlag);
    window.addEventListener('storage', syncSubscriberFlag);
    return () => {
      window.removeEventListener('BYNEX_SUBSCRIBER_UPDATED', syncSubscriberFlag);
      window.removeEventListener('BYNEX_NOTIFICATION_PUBLISHED', syncSubscriberFlag);
      window.removeEventListener('storage', syncSubscriberFlag);
    };
  }, [refreshNotifications]);

  // Instant cross-tab notification sync via BroadcastChannel
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel('bynex_notifications');
      channel.onmessage = () => {
        void refreshNotifications();
      };
    } catch {
      // ignore unsupported environments
    }
    return () => {
      channel?.close();
    };
  }, [refreshNotifications]);

  // Keep server-side subscriber metadata up to date when already subscribed
  useEffect(() => {
    if (!isPushSubscribed || isAdminRoute) return;
    const token = getOrCreateClientToken();
    fetch('/api/notifications/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientToken: token,
        userId: userId || undefined,
        isRealTrader,
        browserPermission: browserPerm,
      }),
    }).catch(() => {});
  }, [isPushSubscribed, userId, isRealTrader, browserPerm, isAdminRoute]);

  useEffect(() => {
    void refreshNotifications();
    const timer = setInterval(() => void refreshNotifications(), 8000);
    return () => {
      clearInterval(timer);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [refreshNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => Date.parse(n.createdAt) > lastSeenAt).length,
    [notifications, lastSeenAt]
  );

  const markAllRead = useCallback(() => {
    const now = Date.now();
    setLastSeenAt(now);
    localStorage.setItem(SEEN_AT_KEY, String(now));
  }, []);

  const subscribeToPush = useCallback(async (): Promise<boolean> => {
    setIsSubscribing(true);
    let perm: NotificationPermission = browserPerm;
    if (typeof window !== 'undefined' && 'Notification' in window && perm !== 'granted') {
      try {
        perm = await Notification.requestPermission();
        setBrowserPerm(perm);
      } catch {
        // continue with in-app push alerts even if browser permission prompt is blocked inside iframe
      }
    }

    try {
      const token = getOrCreateClientToken();
      const res = await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientToken: token,
          userId: userId || undefined,
          isRealTrader,
          browserPermission: perm,
        }),
      });
      if (res.ok) {
        localStorage.setItem(PUSH_SUB_KEY, '1');
        setIsPushSubscribed(true);
        await refreshNotifications();
        return true;
      }
    } catch {
      // fall through
    } finally {
      setIsSubscribing(false);
    }
    return false;
  }, [browserPerm, isRealTrader, refreshNotifications, userId]);

  const unsubscribeFromPush = useCallback(async () => {
    setIsSubscribing(true);
    try {
      const token = getOrCreateClientToken();
      await fetch('/api/notifications/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientToken: token }),
      });
      localStorage.removeItem(PUSH_SUB_KEY);
      setIsPushSubscribed(false);
    } catch {
      // ignore
    } finally {
      setIsSubscribing(false);
    }
  }, []);

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      isPushSubscribed,
      isSubscribing,
      browserPerm,
      activeToast,
      dismissToast,
      markAllRead,
      subscribeToPush,
      unsubscribeFromPush,
      refreshNotifications,
    }),
    [
      notifications,
      unreadCount,
      isPushSubscribed,
      isSubscribing,
      browserPerm,
      activeToast,
      dismissToast,
      markAllRead,
      subscribeToPush,
      unsubscribeFromPush,
      refreshNotifications,
    ]
  );

  const safeToastUrl = isSafeNotificationUrl(activeToast?.url);

  return (
    <NotificationContext.Provider value={value}>
      {children}

      {/* Global In-Trading-App Push Notification Toast */}
      {activeToast && !isAdminRoute && (
        <div className="fixed top-16 right-3 sm:right-5 z-[280] w-[calc(100vw-24px)] max-w-sm animate-in slide-in-from-top-3 fade-in duration-200">
          <div className="bg-[#111722]/95 backdrop-blur-xl border border-red-500/40 rounded-2xl p-4 shadow-2xl shadow-black/60 space-y-2.5">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px] font-black uppercase tracking-widest text-red-400">
                      Live Push Alert
                    </span>
                    {activeToast.targetSegment === 'subscribers' && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[8px] font-black uppercase text-emerald-300">
                        Subscriber
                      </span>
                    )}
                  </div>
                  <h4 className="text-xs font-black text-white truncate">{activeToast.title}</h4>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissToast}
                aria-label="Dismiss alert"
                className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-white/5 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-gray-300 leading-relaxed">{activeToast.body}</p>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
              <span className="text-[9px] text-gray-500 font-mono">
                {formatDistanceToNow(new Date(activeToast.createdAt), { addSuffix: true })}
              </span>
              <div className="flex items-center gap-2">
                {!isPushSubscribed && (
                  <button
                    type="button"
                    onClick={() => void subscribeToPush()}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[10px] font-black uppercase flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Subscribe</span>
                  </button>
                )}
                {isPushSubscribed && (
                  <span className="text-[9px] font-bold text-emerald-400 flex items-center gap-1">
                    <Check className="w-3 h-3" /> Subscribed
                  </span>
                )}
                {safeToastUrl && (
                  <a
                    href={safeToastUrl}
                    target={safeToastUrl.startsWith('http') ? '_blank' : undefined}
                    rel={safeToastUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                    onClick={markAllRead}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-[10px] font-black uppercase flex items-center gap-1"
                  >
                    <span>Open</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </NotificationContext.Provider>
  );
};

export const useNotifications = (): NotificationContextValue => {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
};

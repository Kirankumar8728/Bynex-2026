import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellRing, Check, ExternalLink, Mail, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

export interface BroadcastNotification {
  id: string;
  title: string;
  body: string;
  url: string | null;
  targetSegment: string;
  createdAt: string;
}

interface NotificationCenterProps {
  onOpenEmailOptIn: () => void;
}

const isSafeUrl = (raw?: string | null): string | null => {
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

export const NotificationCenter: React.FC<NotificationCenterProps> = ({ onOpenEmailOptIn }) => {
  const [notifications, setNotifications] = useState<BroadcastNotification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [lastSeenAt, setLastSeenAt] = useState<number>(() => {
    const saved = localStorage.getItem('bynex_notif_seen_at');
    return saved ? Number(saved) || 0 : 0;
  });
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );
  const knownIdsRef = useRef<Set<string>>(new Set());
  const firstLoadRef = useRef(true);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch(`/api/notifications?t=${Date.now()}`, {
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (!Array.isArray(data?.notifications)) return;
      const items = data.notifications as BroadcastNotification[];

      if (!firstLoadRef.current && browserPerm === 'granted' && typeof Notification !== 'undefined') {
        for (const item of items) {
          if (!knownIdsRef.current.has(item.id)) {
            try {
              new Notification(item.title, {
                body: item.body,
                icon: '/app-icon.svg',
              });
            } catch {
              // ignore browser notification runtime limitations inside iframes
            }
          }
        }
      }

      knownIdsRef.current = new Set(items.map((n) => n.id));
      firstLoadRef.current = false;
      setNotifications(items);
    } catch {
      // ignore transient network errors
    }
  }, [browserPerm]);

  useEffect(() => {
    void fetchNotifications();
    const timer = setInterval(() => void fetchNotifications(), 30000);
    return () => clearInterval(timer);
  }, [fetchNotifications]);

  const unreadCount = notifications.filter((n) => Date.parse(n.createdAt) > lastSeenAt).length;

  const markAllRead = () => {
    const now = Date.now();
    setLastSeenAt(now);
    localStorage.setItem('bynex_notif_seen_at', String(now));
  };

  const requestPushPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserPerm(perm);
    } catch {
      // ignore if blocked by iframe policy
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          if (!isOpen) markAllRead();
        }}
        title="Notifications & Alerts"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className="relative w-9 h-9 rounded-xl bg-white/[0.03] border border-white/10 hover:border-red-500/40 flex items-center justify-center text-gray-300 hover:text-white transition-all"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-[240]"
          onClick={() => setIsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-3 top-14 w-80 sm:w-96 bg-[#141922] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-[250]"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-[#0c0f17]">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-red-500" />
                <span className="text-xs font-black uppercase tracking-wider text-white">Notifications</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenEmailOptIn();
                  }}
                  className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[10px] font-bold text-gray-200 flex items-center gap-1"
                  title="Subscribe via Email"
                >
                  <Mail className="w-3 h-3 text-emerald-400" />
                  <span>Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1 text-gray-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {typeof window !== 'undefined' && 'Notification' in window && browserPerm !== 'granted' && (
              <div className="px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between gap-2">
                <span className="text-[11px] text-amber-200">Enable desktop/mobile push alerts?</span>
                <button
                  type="button"
                  onClick={() => void requestPushPermission()}
                  className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-black font-black text-[10px] uppercase rounded-lg shrink-0"
                >
                  Enable
                </button>
              </div>
            )}

            {browserPerm === 'granted' && (
              <div className="px-4 py-1.5 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center gap-1.5 text-[10px] font-bold text-emerald-300">
                <Check className="w-3 h-3" />
                <span>Browser push alerts enabled</span>
              </div>
            )}

            <div className="max-h-80 overflow-y-auto divide-y divide-white/5">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-gray-400">
                  No announcements yet. You&apos;ll see admin broadcasts and alerts here.
                </div>
              ) : (
                notifications.map((n) => {
                  const safeUrl = isSafeUrl(n.url);
                  return (
                    <div key={n.id} className="p-3.5 hover:bg-white/[0.02] space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-white">{n.title}</p>
                        <span className="text-[10px] text-gray-500 shrink-0">
                          {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-300 leading-relaxed">{n.body}</p>
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target={safeUrl.startsWith('http') ? '_blank' : undefined}
                          rel={safeUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 hover:text-emerald-300 pt-1"
                        >
                          <span>Open link</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

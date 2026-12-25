import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, BellRing, Check, ExternalLink, Loader2, Mail, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { isSafeNotificationUrl, useNotifications } from '../contexts/NotificationContext';

interface NotificationCenterProps {
  onOpenEmailOptIn: () => void;
  variant?: 'header' | 'toolbar';
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  onOpenEmailOptIn,
  variant = 'header',
}) => {
  const {
    notifications,
    unreadCount,
    isPushSubscribed,
    isSubscribing,
    browserPerm,
    markAllRead,
    subscribeToPush,
    unsubscribeFromPush,
  } = useNotifications();

  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; right: number }>({
    top: 56,
    right: 12,
  });

  useEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      if (!buttonRef.current || typeof window === 'undefined') return;
      const rect = buttonRef.current.getBoundingClientRect();
      const top = Math.min(window.innerHeight - 120, Math.max(8, rect.bottom + 8));
      const right = Math.max(8, window.innerWidth - rect.right);
      setPopoverCoords({ top, right });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen]);

  const handleToggleOpen = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) markAllRead();
      return next;
    });
  };

  return (
    <div className="relative flex-shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggleOpen}
        title="Trading Notifications & Push Alerts"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className={
          variant === 'toolbar'
            ? `p-2 rounded-lg transition-all relative border ${
                isOpen
                  ? 'bg-red-600 border-red-500 text-white shadow-lg'
                  : 'bg-[#1e2530] border-white/5 text-gray-400 hover:text-white hover:bg-[#283141]'
              }`
            : 'relative w-9 h-9 rounded-xl bg-white/[0.03] border border-white/10 hover:border-red-500/40 flex items-center justify-center text-gray-300 hover:text-white transition-all'
        }
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-red-600 text-white text-[9px] font-black flex items-center justify-center tabular-nums shadow">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-[270]"
          onClick={() => setIsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ top: popoverCoords.top, right: popoverCoords.right }}
            className="fixed w-[calc(100vw-24px)] max-w-sm bg-[#141922] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-[280]"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-[#0c0f17]">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-red-500" />
                <span className="text-xs font-black uppercase tracking-wider text-white">
                  Trading Notifications
                </span>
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
                  aria-label="Close notifications"
                  className="p-1 text-gray-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!isPushSubscribed ? (
              <div className="px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-amber-200">
                    Subscribe to live in-app &amp; push alerts?
                  </p>
                  <p className="text-[10px] text-amber-200/70">
                    Get instant admin market &amp; payout notifications here.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSubscribing}
                  onClick={() => void subscribeToPush()}
                  className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-black font-black text-[10px] uppercase rounded-lg shrink-0 flex items-center gap-1"
                >
                  {isSubscribing && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>Subscribe</span>
                </button>
              </div>
            ) : (
              <div className="px-4 py-2 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between gap-2 text-[10px] font-bold text-emerald-300">
                <div className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Subscribed to in-app alerts
                    {browserPerm === 'granted' ? ' & browser push' : ''}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isSubscribing}
                  onClick={() => void unsubscribeFromPush()}
                  className="text-[9px] uppercase text-gray-400 hover:text-red-400 flex items-center gap-1"
                  title="Unsubscribe from push alerts"
                >
                  <BellOff className="w-3 h-3" />
                  <span>Mute</span>
                </button>
              </div>
            )}

            <div className="max-h-80 overflow-y-auto divide-y divide-white/5">
              {notifications.length === 0 ? (
                <div className="p-6 text-center text-xs text-gray-400">
                  No announcements yet. Live admin push alerts and subscriber updates appear here.
                </div>
              ) : (
                notifications.map((n) => {
                  const safeUrl = isSafeNotificationUrl(n.url);
                  return (
                    <div key={n.id} className="p-3.5 hover:bg-white/[0.02] space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-xs font-bold text-white truncate">{n.title}</p>
                          {n.targetSegment === 'subscribers' && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-[8px] font-black uppercase text-emerald-300 shrink-0">
                              Subscriber
                            </span>
                          )}
                        </div>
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

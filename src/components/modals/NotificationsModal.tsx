import { useRef } from 'react';
import { BellOff, CheckCheck, Trash2, X } from 'lucide-react';
import { useLaxDb } from '../../context/LaxDbContext';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import { formatDateTime } from '../../utils/time';

interface NotificationsModalProps {
  open: boolean;
  onClose: () => void;
}

export function NotificationsModal({ open, onClose }: NotificationsModalProps) {
  const { db, markAllNotificationsRead, clearNotifications } = useLaxDb();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalAccessibility(open, dialogRef);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      className="absolute inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col safe-pt"
    >
      <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-white/10">
        <h2 className="text-base font-semibold text-white">Activity</h2>
        <div className="flex items-center gap-2">
          {db.notifications.length > 0 && (
            <>
              <button
                type="button"
                onClick={markAllNotificationsRead}
                aria-label="Mark all read"
                className="w-10 h-10 glass-pill rounded-full flex items-center justify-center"
              >
                <CheckCheck className="w-4 h-4 text-white" />
              </button>
              <button
                type="button"
                onClick={clearNotifications}
                aria-label="Clear activity"
                className="w-10 h-10 glass-pill rounded-full flex items-center justify-center text-zinc-400 hover:text-red-300"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="w-11 h-11 glass-pill rounded-full flex items-center justify-center"
          >
            <X className="w-5 h-5 text-white" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto hide-scrollbar px-6 py-5 space-y-3">
        {db.notifications.length === 0 ? (
          <div className="glass-pill rounded-[24px] p-8 flex flex-col items-center text-center gap-2 mt-6">
            <BellOff className="w-6 h-6 text-zinc-500" />
            <p className="text-sm font-medium text-white">No activity yet</p>
            <p className="text-xs text-zinc-500">
              Local database events appear here as you create folders, notes, and podcasts.
            </p>
          </div>
        ) : (
          db.notifications.map((item) => (
            <div
              key={item.id}
              className={`glass-pill rounded-[24px] p-4 flex flex-col gap-1 ${
                item.read ? 'opacity-70' : 'border-white/20'
              }`}
            >
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-white">
                  {item.title}
                </span>
                <span className="text-[10px] text-zinc-500">
                  {formatDateTime(item.createdAt)}
                </span>
              </div>
              <p className="text-xs text-zinc-400">{item.body}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

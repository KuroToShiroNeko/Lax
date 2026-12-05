import { Bell, Hexagon, User } from 'lucide-react';
import { getInitials, getTimeGreeting } from '../../utils/time';

interface UserHeaderProps {
  displayName: string;
  avatarDataUrl: string | null;
  unreadCount: number;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onOpenNotifications: () => void;
}

export function UserHeader({
  displayName,
  avatarDataUrl,
  unreadCount,
  onOpenProfile,
  onOpenSettings,
  onOpenNotifications,
}: UserHeaderProps) {
  const greeting = getTimeGreeting();
  const hasName = displayName.trim().length > 0;

  return (
    <header className="shrink-0 px-7 pt-3">
      <div className="flex items-center justify-between mb-7">
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-4 text-left group transition-transform active:scale-95"
        >
          <div className="w-12 h-12 rounded-full overflow-hidden border border-white/10 bg-white/5 flex items-center justify-center shrink-0">
            {avatarDataUrl ? (
              <img
                src={avatarDataUrl}
                alt={displayName || 'User profile'}
                className="w-full h-full object-cover"
              />
            ) : hasName ? (
              <span className="text-sm font-semibold text-white">
                {getInitials(displayName)}
              </span>
            ) : (
              <User className="w-5 h-5 text-zinc-400" />
            )}
          </div>
          <div className="flex flex-col">
            <span className="text-zinc-500 text-xs group-hover:text-zinc-300 transition-colors">
              {hasName ? `Hello ${displayName}` : 'Tap to set your name'}
            </span>
            <span className="text-white font-semibold text-lg leading-snug">
              {greeting}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-3">
          <button
            id="settings-btn"
            type="button"
            aria-label="Settings"
            onClick={onOpenSettings}
            className="w-10 h-10 glass-pill rounded-full flex items-center justify-center transition-transform active:scale-95 hover:bg-white/15"
          >
            <Hexagon className="w-[18px] h-[18px] text-white" />
          </button>
          <button
            id="notification-btn"
            type="button"
            aria-label="Notifications"
            onClick={onOpenNotifications}
            className="relative w-10 h-10 glass-pill rounded-full flex items-center justify-center transition-transform active:scale-95 hover:bg-white/15"
          >
            <Bell className="w-[18px] h-[18px] text-white" />
            {unreadCount > 0 && (
              <span
                aria-label={`${unreadCount} unread notifications`}
                className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#FF6B4A]"
              />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

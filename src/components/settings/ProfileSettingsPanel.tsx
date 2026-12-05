import React, { useRef } from 'react';
import { User } from 'lucide-react';
import { processAvatarFile } from '../../utils/image';
import { getInitials } from '../../utils/time';

interface ProfileSettingsPanelProps {
  displayName: string;
  onDisplayNameChange: (name: string) => void;
  avatarDataUrl: string | null;
  onAvatarUpdated: (dataUrl: string | null, statusMsg: string) => void;
  onError: (message: string) => void;
}

export function ProfileSettingsPanel({
  displayName,
  onDisplayNameChange,
  avatarDataUrl,
  onAvatarUpdated,
  onError,
}: ProfileSettingsPanelProps) {
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await processAvatarFile(file, 256);
      onAvatarUpdated(compressed, 'Profile photo updated.');
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Failed to process profile photo.',
      );
    }
  };

  return (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
        Profile
      </h3>
      <div>
        <label
          htmlFor="settings-display-name"
          className="block text-xs text-zinc-400 mb-1.5"
        >
          Your name
        </label>
        <input
          id="settings-display-name"
          type="text"
          value={displayName}
          onChange={(e) => onDisplayNameChange(e.target.value)}
          placeholder="Enter your name"
          className="w-full glass-pill rounded-2xl px-4 py-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
        />
      </div>

      <div className="flex items-center justify-between gap-3 glass-pill rounded-2xl p-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-full overflow-hidden border border-white/15 bg-white/5 flex items-center justify-center shrink-0">
            {avatarDataUrl ? (
              <img
                src={avatarDataUrl}
                alt="Profile preview"
                className="w-full h-full object-cover"
              />
            ) : displayName.trim() ? (
              <span className="text-xs font-semibold text-white">
                {getInitials(displayName)}
              </span>
            ) : (
              <User className="w-4 h-4 text-zinc-400" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-white">Profile Photo</p>
            <p className="text-[11px] text-zinc-500 truncate">
              Resized & saved locally
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {avatarDataUrl && (
            <button
              type="button"
              onClick={() => onAvatarUpdated(null, 'Profile photo removed.')}
              className="px-3 py-2 rounded-full text-[11px] bg-white/10 text-zinc-300"
            >
              Remove
            </button>
          )}
          <button
            type="button"
            onClick={() => avatarInputRef.current?.click()}
            className="px-4 py-2 rounded-full bg-white text-black text-xs font-semibold active:scale-95 transition-transform"
          >
            Upload
          </button>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            aria-label="Upload profile photo"
            onChange={handleAvatarUpload}
            className="sr-only"
          />
        </div>
      </div>
    </section>
  );
}

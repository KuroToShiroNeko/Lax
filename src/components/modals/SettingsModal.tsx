import React, { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Upload, X } from 'lucide-react';
import { useLaxDb } from '../../context/LaxDbContext';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { db, updateProfile, exportJson, importJson, resetDatabase } = useLaxDb();
  const [displayName, setDisplayName] = useState('');
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(null);
  const [endpoint, setEndpoint] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setDisplayName(db.profile.displayName);
    setAvatarDataUrl(db.profile.avatarDataUrl);
    setEndpoint(db.profile.aiProvider?.endpoint ?? '');
    setApiKey(db.profile.aiProvider?.apiKey ?? '');
    setModel(db.profile.aiProvider?.model ?? '');
    setStatus(null);
    setConfirmReset(false);
  }, [open, db.profile]);

  if (!open) return null;

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setStatus('Please pick an avatar image smaller than 512 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const hasAi = endpoint.trim() || apiKey.trim();
    updateProfile({
      displayName,
      avatarDataUrl,
      aiProvider: hasAi
        ? {
            endpoint: endpoint.trim(),
            apiKey: apiKey.trim(),
            model: model.trim(),
          }
        : null,
    });
    setStatus('Settings saved to local storage.');
  };

  const handleExport = () => {
    const json = exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lax-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus('Exported local database backup.');
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (typeof reader.result === 'string') {
          importJson(reader.result);
          setStatus('Imported backup successfully.');
        }
      } catch (err) {
        setStatus(err instanceof Error ? err.message : 'Failed to import backup.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    resetDatabase();
    setDisplayName('');
    setAvatarDataUrl(null);
    setEndpoint('');
    setApiKey('');
    setModel('');
    setConfirmReset(false);
    setStatus('Local database cleared.');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="absolute inset-0 z-50 bg-black/85 backdrop-blur-xl flex flex-col"
    >
      <div className="flex items-center justify-between px-6 py-5 border-b border-white/5">
        <h2 className="text-base font-semibold text-white">Settings & Storage</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="w-9 h-9 glass-pill rounded-full flex items-center justify-center"
        >
          <X className="w-4 h-4 text-white" />
        </button>
      </div>

      <form
        onSubmit={handleSave}
        className="flex-1 overflow-y-auto hide-scrollbar px-6 py-5 space-y-6 pb-16"
      >
        {status && (
          <div className="glass-pill rounded-2xl px-4 py-3 text-xs text-zinc-200 border-white/20">
            {status}
          </div>
        )}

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
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Enter your name"
              className="w-full glass-pill rounded-2xl px-4 py-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
            />
          </div>

          <div className="flex items-center justify-between glass-pill rounded-2xl p-3.5">
            <div>
              <p className="text-xs font-medium text-white">Profile Photo</p>
              <p className="text-[11px] text-zinc-500">Stored locally on device</p>
            </div>
            <div className="flex items-center gap-2">
              {avatarDataUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarDataUrl(null)}
                  className="px-3 py-1.5 rounded-full text-[11px] bg-white/10 text-zinc-300"
                >
                  Remove
                </button>
              )}
              <label className="px-3.5 py-1.5 rounded-full bg-white text-black text-[11px] font-semibold cursor-pointer">
                Upload
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            AI Provider (Optional)
          </h3>
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Connect any OpenAI-compatible endpoint to power Lax AI chat with your
            own API key. Credentials stay solely in your device&apos;s local storage.
          </p>
          <input
            type="url"
            value={endpoint}
            onChange={(e) => setEndpoint(e.target.value)}
            placeholder="Endpoint URL (e.g. https://api.openai.com/v1)"
            className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
          />
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="API key"
            className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
          />
          <input
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="Model name (optional)"
            className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
          />
        </section>

        <button
          type="submit"
          className="w-full py-3 rounded-full nav-pill-orange text-black text-xs font-semibold"
        >
          Save Settings
        </button>

        <section className="space-y-3 pt-2 border-t border-white/5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Local Storage Database
          </h3>
          <div className="glass-pill rounded-2xl p-4 text-xs text-zinc-400 flex justify-between">
            <span>Notes: {db.notes.length}</span>
            <span>Folders: {db.folders.length}</span>
            <span>Podcasts: {db.podcasts.length}</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleExport}
              className="flex items-center justify-center gap-2 py-3 glass-pill rounded-2xl text-xs font-medium text-white"
            >
              <Download className="w-4 h-4" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 py-3 glass-pill rounded-2xl text-xs font-medium text-white"
            >
              <Upload className="w-4 h-4" />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImport}
              className="hidden"
            />
          </div>

          <button
            type="button"
            onClick={handleReset}
            className={`w-full flex items-center justify-center gap-2 py-3 rounded-2xl text-xs font-medium border transition-colors ${
              confirmReset
                ? 'bg-red-500/20 border-red-500/40 text-red-200'
                : 'glass-pill text-zinc-400 hover:text-red-300'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
            {confirmReset
              ? 'Tap again to erase all local data'
              : 'Reset Local Database'}
          </button>
        </section>
      </form>
    </div>
  );
}

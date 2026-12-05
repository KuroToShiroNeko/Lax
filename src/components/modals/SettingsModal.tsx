import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  RefreshCw,
  RotateCcw,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useLaxDb } from '../../context/LaxDbContext';
import {
  AI_PROVIDER_PRESETS,
  fetchAvailableModels,
  resolveProviderId,
  type AiModelOption,
} from '../../services/aiService';
import type { AiProviderId } from '../../types/lax';
import { processAvatarFile } from '../../utils/image';
import { getInitials } from '../../utils/time';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const PROVIDER_ORDER: AiProviderId[] = ['openai', 'grok', 'gemini', 'custom'];

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { db, updateProfile, exportJson, importJson, resetDatabase } = useLaxDb();

  const [displayName, setDisplayName] = useState('');
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(null);
  const [provider, setProvider] = useState<AiProviderId>('openai');
  const [endpoint, setEndpoint] = useState(
    AI_PROVIDER_PRESETS.openai.defaultEndpoint,
  );
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [model, setModel] = useState(AI_PROVIDER_PRESETS.openai.defaultModel);
  const [fetchedModels, setFetchedModels] = useState<AiModelOption[] | null>(
    null,
  );
  const [fetchingModels, setFetchingModels] = useState(false);

  const [status, setStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setDisplayName(db.profile.displayName);
    setAvatarDataUrl(db.profile.avatarDataUrl);

    const saved = db.profile.aiProvider;
    const resolved = saved ? resolveProviderId(saved) : 'openai';
    const preset = AI_PROVIDER_PRESETS[resolved];

    setProvider(resolved);
    setEndpoint(saved?.endpoint || preset.defaultEndpoint);
    setApiKey(saved?.apiKey || '');
    setModel(saved?.model || preset.defaultModel);
    setFetchedModels(null);
    setShowApiKey(false);
    setStatus(null);
    setErrorMsg(null);
    setConfirmReset(false);
  }, [open, db.profile]);

  const modelOptions = useMemo(() => {
    const base = fetchedModels ?? AI_PROVIDER_PRESETS[provider].models;
    if (model && !base.some((m) => m.id === model)) {
      return [{ id: model, label: `${model} (Custom)` }, ...base];
    }
    return base;
  }, [fetchedModels, provider, model]);

  if (!open) return null;

  const handleProviderChange = (nextProvider: AiProviderId) => {
    const preset = AI_PROVIDER_PRESETS[nextProvider];
    setProvider(nextProvider);
    setEndpoint(preset.defaultEndpoint);
    setModel(preset.defaultModel);
    setFetchedModels(null);
    setErrorMsg(null);
    setStatus(null);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await processAvatarFile(file, 256);
      setAvatarDataUrl(compressed);
      updateProfile({ avatarDataUrl: compressed });
      setStatus('Profile photo updated.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to process profile photo.',
      );
    }
  };

  const handleRemoveAvatar = () => {
    setAvatarDataUrl(null);
    updateProfile({ avatarDataUrl: null });
    setStatus('Profile photo removed.');
  };

  const handleFetchModels = async () => {
    setErrorMsg(null);
    setStatus(null);
    setFetchingModels(true);
    try {
      const liveModels = await fetchAvailableModels({
        provider,
        endpoint,
        apiKey,
      });
      setFetchedModels(liveModels);
      if (liveModels.length > 0 && !liveModels.some((m) => m.id === model)) {
        setModel(liveModels[0].id);
      }
      setStatus(
        `Loaded ${liveModels.length} live ${AI_PROVIDER_PRESETS[provider].name} model(s).`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to fetch live models.',
      );
    } finally {
      setFetchingModels(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedKey = apiKey.trim();
    const trimmedEndpoint =
      endpoint.trim() || AI_PROVIDER_PRESETS[provider].defaultEndpoint;
    const trimmedModel =
      model.trim() || AI_PROVIDER_PRESETS[provider].defaultModel;

    updateProfile({
      displayName,
      avatarDataUrl,
      aiProvider: trimmedKey
        ? {
            provider,
            endpoint: trimmedEndpoint,
            apiKey: trimmedKey,
            model: trimmedModel,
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
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (typeof reader.result === 'string') {
          importJson(reader.result);
          setStatus('Imported backup successfully.');
          setErrorMsg(null);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Failed to import backup.',
        );
      }
    };
    reader.readAsText(file);
  };

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    resetDatabase();
    setDisplayName('');
    setAvatarDataUrl(null);
    setProvider('openai');
    setEndpoint(AI_PROVIDER_PRESETS.openai.defaultEndpoint);
    setApiKey('');
    setModel(AI_PROVIDER_PRESETS.openai.defaultModel);
    setFetchedModels(null);
    setConfirmReset(false);
    setStatus('Local database cleared.');
    setErrorMsg(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      className="absolute inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col safe-pt"
    >
      <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-white/10">
        <h2 className="text-base font-semibold text-white">
          Settings & Storage
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="w-11 h-11 glass-pill rounded-full flex items-center justify-center active:scale-95 transition-transform"
        >
          <X className="w-5 h-5 text-white" />
        </button>
      </div>

      <form
        onSubmit={handleSave}
        className="flex-1 overflow-y-auto hide-scrollbar px-6 py-5 space-y-6 pb-16"
      >
        {status && (
          <div className="glass-pill rounded-2xl px-4 py-3 text-xs text-emerald-200 border-emerald-400/30 bg-emerald-500/10">
            {status}
          </div>
        )}

        {errorMsg && (
          <div className="glass-pill rounded-2xl px-4 py-3 text-xs text-red-200 border-red-400/30 bg-red-500/15">
            {errorMsg}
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
                  onClick={handleRemoveAvatar}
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

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              AI Provider
            </h3>
            <span className="text-[11px] text-zinc-500">
              Keys stay in local storage
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="AI Provider"
            className="grid grid-cols-4 gap-2"
          >
            {PROVIDER_ORDER.map((id) => {
              const active = provider === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleProviderChange(id)}
                  className={`py-2.5 px-2 rounded-2xl text-[11px] font-medium border transition-colors ${
                    active
                      ? 'nav-pill-purple text-white border-transparent font-semibold'
                      : 'glass-pill text-zinc-300 border-white/10'
                  }`}
                >
                  {AI_PROVIDER_PRESETS[id].name.replace(' (xAI)', '')}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <input
              type={showApiKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={`${AI_PROVIDER_PRESETS[provider].name} API key`}
              aria-label="AI API key"
              className="w-full glass-pill rounded-2xl pl-4 pr-11 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((v) => !v)}
              aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-1"
            >
              {showApiKey ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="settings-model-select"
                className="text-xs text-zinc-400"
              >
                Model
              </label>
              <button
                type="button"
                onClick={handleFetchModels}
                disabled={fetchingModels}
                className="inline-flex items-center gap-1 text-[11px] text-[#A78BFA] hover:underline disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3 h-3 ${fetchingModels ? 'animate-spin' : ''}`}
                />
                {fetchingModels ? 'Fetching...' : 'Fetch live models'}
              </button>
            </div>

            {modelOptions.length > 0 && (
              <select
                id="settings-model-select"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white bg-zinc-950 focus:outline-none focus:border-white/30"
              >
                {modelOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Or type any model ID..."
              aria-label="Custom model ID"
              className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
            />
          </div>

          {provider === 'custom' && (
            <input
              type="url"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="OpenAI-compatible base URL (e.g. https://openrouter.ai/api/v1)"
              aria-label="Custom endpoint URL"
              className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
            />
          )}
        </section>

        <button
          type="submit"
          className="w-full py-3.5 rounded-full nav-pill-orange text-black text-xs font-semibold active:scale-[0.99] transition-transform"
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
              onClick={() => backupInputRef.current?.click()}
              className="flex items-center justify-center gap-2 py-3 glass-pill rounded-2xl text-xs font-medium text-white"
            >
              <Upload className="w-4 h-4" />
              Import JSON
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json"
              aria-label="Import backup JSON"
              onChange={handleImport}
              className="sr-only"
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

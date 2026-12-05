import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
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
import type {
  AiProviderId,
  FontFamilyOption,
  FontSizeOption,
  ReadingMeasureOption,
  ThemeMode,
} from '../../types/lax';
import { processAvatarFile } from '../../utils/image';
import { getInitials } from '../../utils/time';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const PROVIDER_ORDER: AiProviderId[] = [
  'openai',
  'anthropic',
  'grok',
  'gemini',
  'ollama',
  'custom',
];

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const {
    db,
    activeFolders,
    activeNotes,
    updateProfile,
    exportJson,
    importJson,
    exportZipBytes,
    importZipBytes,
    importMarkdownFiles,
    enableVaultLock,
    lockVault,
    disableVaultLock,
    resetDatabase,
  } = useLaxDb();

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

  // Appearance & Typography
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [fontSize, setFontSize] = useState<FontSizeOption>('md');
  const [fontFamily, setFontFamily] = useState<FontFamilyOption>('sans');
  const [readingMeasure, setReadingMeasure] =
    useState<ReadingMeasureOption>('comfortable');

  // Vault Security
  const [vaultPin, setVaultPin] = useState('');
  const [encryptAtRest, setEncryptAtRest] = useState(true);

  const [status, setStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const mergeInputRef = useRef<HTMLInputElement | null>(null);
  const zipImportInputRef = useRef<HTMLInputElement | null>(null);
  const mdImportInputRef = useRef<HTMLInputElement | null>(null);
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
    setTheme(db.profile.theme ?? 'dark');
    setFontSize(db.profile.fontSize ?? 'md');
    setFontFamily(db.profile.fontFamily ?? 'sans');
    setReadingMeasure(db.profile.readingMeasure ?? 'comfortable');
    setVaultPin('');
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
    const preset = AI_PROVIDER_PRESETS[provider];
    const trimmedKey = apiKey.trim();
    const trimmedEndpoint = endpoint.trim() || preset.defaultEndpoint;
    const trimmedModel = model.trim() || preset.defaultModel;

    const shouldSaveAi = preset.requiresKey
      ? Boolean(trimmedKey)
      : Boolean(trimmedEndpoint);

    updateProfile({
      displayName,
      avatarDataUrl,
      theme,
      fontSize,
      fontFamily,
      readingMeasure,
      aiProvider: shouldSaveAi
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

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportZip = () => {
    const bytes = exportZipBytes();
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    downloadBlob(
      new Blob([buffer], { type: 'application/zip' }),
      `lax-markdown-workspace-${new Date().toISOString().slice(0, 10)}.zip`,
    );
    setStatus('Exported Markdown + YAML workspace (.zip).');
  };

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const res = importZipBytes(buf);
      setStatus(`Imported ${res.importedNotes} Markdown note(s) from ZIP.`);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to import ZIP archive.',
      );
    }
  };

  const handleImportMarkdownFiles = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    try {
      const loaded = await Promise.all(
        files.map(async (f) => ({ name: f.name, content: await f.text() })),
      );
      const res = importMarkdownFiles(loaded);
      setStatus(`Imported ${res.importedNotes} .md file(s).`);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to import Markdown files.',
      );
    }
  };

  const handleExportJson = () => {
    const json = exportJson();
    downloadBlob(
      new Blob([json], { type: 'application/json' }),
      `lax-backup-${new Date().toISOString().slice(0, 10)}.json`,
    );
    setStatus('Exported local database JSON backup.');
  };

  const handleImportJson = (
    e: React.ChangeEvent<HTMLInputElement>,
    merge: boolean,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        if (typeof reader.result === 'string') {
          importJson(reader.result, merge);
          setStatus(
            merge
              ? 'Merged incoming backup using conflict-free revisions.'
              : 'Imported backup successfully.',
          );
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

  const handleEnableVault = async () => {
    setErrorMsg(null);
    try {
      await enableVaultLock(vaultPin, encryptAtRest);
      setVaultPin('');
      setStatus(
        encryptAtRest
          ? 'Vault Lock & AES-256-GCM encryption enabled.'
          : 'Vault Lock enabled.',
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not enable Vault Lock.',
      );
    }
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

  const preset = AI_PROVIDER_PRESETS[provider];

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
        className="flex-1 overflow-y-auto hide-scrollbar px-6 py-5 space-y-6 pb-20"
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

        {/* Profile */}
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

        {/* Appearance & Typography */}
        <section className="space-y-3 pt-2 border-t border-white/5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Appearance & Typography
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {(['dark', 'light', 'system'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`py-2 rounded-2xl text-xs capitalize border ${
                  theme === t
                    ? 'bg-white text-black font-semibold border-transparent'
                    : 'glass-pill text-zinc-300'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <select
              aria-label="Font family"
              value={fontFamily}
              onChange={(e) => setFontFamily(e.target.value as FontFamilyOption)}
              className="glass-pill rounded-2xl px-3.5 py-2.5 text-xs text-white bg-zinc-950"
            >
              <option value="sans">Sans (Jakarta)</option>
              <option value="serif">Serif (Editorial)</option>
              <option value="mono">Monospace</option>
            </select>
            <select
              aria-label="Font size"
              value={fontSize}
              onChange={(e) => setFontSize(e.target.value as FontSizeOption)}
              className="glass-pill rounded-2xl px-3.5 py-2.5 text-xs text-white bg-zinc-950"
            >
              <option value="sm">Small Text</option>
              <option value="md">Medium Text</option>
              <option value="lg">Large Text</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'comfortable', label: 'Measure: 68ch' },
                { id: 'wide', label: 'Measure: Full' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setReadingMeasure(opt.id)}
                className={`py-2 rounded-2xl text-xs border ${
                  readingMeasure === opt.id
                    ? 'bg-white text-black font-semibold border-transparent'
                    : 'glass-pill text-zinc-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {/* AI Provider */}
        <section className="space-y-3 pt-2 border-t border-white/5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              AI Provider (BYOK / Local)
            </h3>
            <span className="text-[11px] text-zinc-500">
              Keys stay in local storage
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="AI Provider"
            className="grid grid-cols-3 gap-2"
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

          {preset.requiresKey && (
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={`${preset.name} API key`}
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
          )}

          {(provider === 'custom' || provider === 'ollama') && (
            <input
              type="url"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="Endpoint URL (e.g. http://localhost:11434/v1)"
              aria-label="Endpoint URL"
              className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
            />
          )}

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
        </section>

        <button
          type="submit"
          className="w-full py-3.5 rounded-full nav-pill-orange text-black text-xs font-semibold active:scale-[0.99] transition-transform"
        >
          Save Settings
        </button>

        {/* Privacy & Encryption */}
        <section className="space-y-3 pt-2 border-t border-white/5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Vault Privacy & Encryption (AES-256-GCM)
          </h3>
          {db.profile.vaultSecurity?.enabled ? (
            <div className="glass-pill rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs text-emerald-300">
                <ShieldCheck className="w-4 h-4" />
                Vault Lock active
                {db.profile.vaultSecurity.encryptAtRest
                  ? ' (Encrypted at rest)'
                  : ''}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    lockVault();
                    onClose();
                  }}
                  className="py-2.5 glass-pill rounded-2xl text-xs font-medium text-white flex items-center justify-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Lock Now
                </button>
                <button
                  type="button"
                  onClick={() => {
                    disableVaultLock();
                    setStatus('Vault Lock disabled.');
                  }}
                  className="py-2.5 glass-pill rounded-2xl text-xs font-medium text-red-300"
                >
                  Disable Lock
                </button>
              </div>
            </div>
          ) : (
            <div className="glass-pill rounded-2xl p-4 space-y-3">
              <input
                type="password"
                value={vaultPin}
                onChange={(e) => setVaultPin(e.target.value)}
                placeholder="Set passphrase / PIN (min 4 chars)..."
                className="w-full glass-pill rounded-2xl px-3.5 py-2.5 text-xs text-white"
              />
              <label className="flex items-center gap-2 text-[11px] text-zinc-300">
                <input
                  type="checkbox"
                  checked={encryptAtRest}
                  onChange={(e) => setEncryptAtRest(e.target.checked)}
                />
                Encrypt stored database with AES-256-GCM (E2EE at rest)
              </label>
              <button
                type="button"
                onClick={() => void handleEnableVault()}
                disabled={vaultPin.trim().length < 4}
                className="w-full py-2.5 rounded-full nav-pill-purple text-white text-xs font-semibold disabled:opacity-40"
              >
                Enable Vault Lock
              </button>
            </div>
          )}
        </section>

        {/* Zero Lock-In Export & Import */}
        <section className="space-y-3 pt-2 border-t border-white/5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Portable Markdown & Local Database
          </h3>
          <div className="glass-pill rounded-2xl p-4 text-xs text-zinc-400 flex justify-between">
            <span>Notes: {activeNotes.length}</span>
            <span>Folders: {activeFolders.length}</span>
            <span>Files: {db.attachments?.length ?? 0}</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleExportZip}
              className="flex items-center justify-center gap-2 py-3 nav-pill-purple rounded-2xl text-xs font-semibold text-white"
            >
              <Archive className="w-4 h-4" />
              Export .ZIP (.md)
            </button>
            <button
              type="button"
              onClick={() => zipImportInputRef.current?.click()}
              className="flex items-center justify-center gap-2 py-3 glass-pill rounded-2xl text-xs font-medium text-white"
            >
              <FileUp className="w-4 h-4" />
              Import .ZIP
            </button>
            <input
              ref={zipImportInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => void handleImportZip(e)}
              className="sr-only"
            />
          </div>

          <button
            type="button"
            onClick={() => mdImportInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 py-2.5 glass-pill rounded-2xl text-xs font-medium text-white"
          >
            <Upload className="w-4 h-4" />
            Import Markdown (.md) Files
          </button>
          <input
            ref={mdImportInputRef}
            type="file"
            multiple
            accept=".md,text/markdown,text/plain"
            onChange={(e) => void handleImportMarkdownFiles(e)}
            className="sr-only"
          />

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="flex items-center justify-center gap-1.5 py-2.5 glass-pill rounded-2xl text-[11px] font-medium text-white"
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 py-2.5 glass-pill rounded-2xl text-[11px] font-medium text-white"
            >
              <Upload className="w-3.5 h-3.5" />
              Restore
            </button>
            <button
              type="button"
              onClick={() => mergeInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 py-2.5 glass-pill rounded-2xl text-[11px] font-medium text-white"
            >
              Merge Sync
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json"
              onChange={(e) => handleImportJson(e, false)}
              className="sr-only"
            />
            <input
              ref={mergeInputRef}
              type="file"
              accept="application/json"
              onChange={(e) => handleImportJson(e, true)}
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

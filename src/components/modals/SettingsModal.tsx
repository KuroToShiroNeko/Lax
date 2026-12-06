import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useLaxDb } from '../../context/LaxDbContext';
import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import {
  AI_PROVIDER_PRESETS,
  CUSTOM_ENDPOINT_TEMPLATES,
  fetchAvailableModels,
  resolveProviderId,
  testAiConnection,
  type AiModelOption,
  type CustomEndpointTemplate,
} from '../../services/aiService';
import type {
  AiProviderId,
  FontFamilyOption,
  FontSizeOption,
  ReadingMeasureOption,
  ThemeMode,
} from '../../types/lax';
import { ProfileSettingsPanel } from '../settings/ProfileSettingsPanel';
import { AppearanceSettingsPanel } from '../settings/AppearanceSettingsPanel';
import {
  AiProviderSettingsPanel,
  type AiConnectionTestState,
} from '../settings/AiProviderSettingsPanel';
import { VaultSecurityPanel } from '../settings/VaultSecurityPanel';
import { BackupExportPanel } from '../settings/BackupExportPanel';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  onReplayIntro?: () => void;
}

export function SettingsModal({
  open,
  onClose,
  onReplayIntro,
}: SettingsModalProps) {
  const {
    db,
    activeFolders,
    activeNotes,
    attachments,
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
  const [aiTouched, setAiTouched] = useState(false);
  const [connectionTest, setConnectionTest] = useState<AiConnectionTestState>({
    status: 'idle',
  });
  const providerDraftsRef = useRef<
    Partial<
      Record<AiProviderId, { endpoint: string; apiKey: string; model: string }>
    >
  >({});

  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [fontSize, setFontSize] = useState<FontSizeOption>('md');
  const [fontFamily, setFontFamily] = useState<FontFamilyOption>('sans');
  const [readingMeasure, setReadingMeasure] =
    useState<ReadingMeasureOption>('comfortable');
  const [startupAnimation, setStartupAnimation] = useState(true);

  const [status, setStatus] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalAccessibility(open, dialogRef);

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
    providerDraftsRef.current = {
      [resolved]: {
        endpoint: saved?.endpoint || preset.defaultEndpoint,
        apiKey: saved?.apiKey || '',
        model: saved?.model || preset.defaultModel,
      },
    };
    setAiTouched(false);
    setConnectionTest({ status: 'idle' });
    setTheme(db.profile.theme ?? 'dark');
    setFontSize(db.profile.fontSize ?? 'md');
    setFontFamily(db.profile.fontFamily ?? 'sans');
    setReadingMeasure(db.profile.readingMeasure ?? 'comfortable');
    setStartupAnimation(db.profile.startupAnimation ?? true);
    setFetchedModels(null);
    setShowApiKey(false);
    setStatus(null);
    setErrorMsg(null);
  }, [open, db.profile]);

  const modelOptions = useMemo(() => {
    const base = fetchedModels ?? AI_PROVIDER_PRESETS[provider].models;
    if (model && !base.some((m) => m.id === model)) {
      return [{ id: model, label: `${model} (Custom)` }, ...base];
    }
    return base;
  }, [fetchedModels, provider, model]);

  if (!open) return null;

  const showStatus = (message: string) => {
    setErrorMsg(null);
    setStatus(message);
  };

  const showError = (message: string) => {
    setStatus(null);
    setErrorMsg(message);
  };

  const handleProviderChange = (nextProvider: AiProviderId) => {
    providerDraftsRef.current[provider] = { endpoint, apiKey, model };
    const restored = providerDraftsRef.current[nextProvider];
    const preset = AI_PROVIDER_PRESETS[nextProvider];
    setProvider(nextProvider);
    setEndpoint(restored?.endpoint ?? preset.defaultEndpoint);
    setApiKey(restored?.apiKey ?? '');
    setModel(restored?.model ?? preset.defaultModel);
    setFetchedModels(null);
    setConnectionTest({ status: 'idle' });
    setAiTouched(true);
    setErrorMsg(null);
    setStatus(null);
  };

  const handleApplyCustomTemplate = (tpl: CustomEndpointTemplate) => {
    setProvider('custom');
    setEndpoint(tpl.endpoint);
    setModel(tpl.defaultModel);
    setFetchedModels(null);
    setConnectionTest({ status: 'idle' });
    setAiTouched(true);
    setErrorMsg(null);
  };

  const handleSwitchSuggestedProvider = (
    suggestedProvider: AiProviderId,
    templateId?: string,
  ) => {
    const currentKey = apiKey.trim();
    providerDraftsRef.current[provider] = { endpoint, apiKey: '', model };
    const preset = AI_PROVIDER_PRESETS[suggestedProvider];
    const tpl = templateId
      ? CUSTOM_ENDPOINT_TEMPLATES.find((t) => t.id === templateId)
      : undefined;
    setProvider(suggestedProvider);
    setEndpoint(tpl?.endpoint ?? preset.defaultEndpoint);
    setModel(tpl?.defaultModel ?? preset.defaultModel);
    setApiKey(currentKey);
    setFetchedModels(null);
    setConnectionTest({ status: 'idle' });
    setAiTouched(true);
    setErrorMsg(null);
  };

  const handleClearAiConfig = () => {
    providerDraftsRef.current = {};
    setApiKey('');
    if (provider === 'custom') {
      setEndpoint('');
      setModel('');
    }
    setConnectionTest({ status: 'idle' });
    setAiTouched(false);
    updateProfile({ aiProvider: null });
    showStatus('AI provider settings cleared.');
  };

  const handleTestConnection = async () => {
    setErrorMsg(null);
    setStatus(null);
    setConnectionTest({ status: 'testing', message: 'Testing connection...' });
    try {
      const res = await testAiConnection({
        provider,
        endpoint,
        apiKey,
        model,
      });
      setConnectionTest({
        status: 'ok',
        message: `Connected to ${AI_PROVIDER_PRESETS[provider].name} (${res.model}) in ${res.latencyMs}ms.`,
      });
    } catch (err) {
      setConnectionTest({
        status: 'error',
        message:
          err instanceof Error ? err.message : 'AI connection test failed.',
      });
    }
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

    if (
      provider === 'custom' &&
      (trimmedEndpoint || trimmedKey) &&
      !trimmedModel
    ) {
      showError('Enter a Model ID for your Custom / LAN provider before saving.');
      return;
    }

    if (aiTouched && preset.requiresKey && !trimmedKey) {
      showError(
        `Enter your ${preset.name} API key before saving (or tap Clear to disable AI).`,
      );
      return;
    }

    const shouldSaveAi = preset.requiresKey
      ? Boolean(trimmedKey && trimmedModel)
      : Boolean(trimmedEndpoint && trimmedModel);

    updateProfile({
      displayName,
      avatarDataUrl,
      theme,
      fontSize,
      fontFamily,
      readingMeasure,
      startupAnimation,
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

  const handleResetAll = () => {
    resetDatabase();
    setDisplayName('');
    setAvatarDataUrl(null);
    setProvider('openai');
    setEndpoint(AI_PROVIDER_PRESETS.openai.defaultEndpoint);
    setApiKey('');
    setModel(AI_PROVIDER_PRESETS.openai.defaultModel);
    setFetchedModels(null);
    showStatus('Local database cleared.');
  };

  return (
    <div
      ref={dialogRef}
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

        <ProfileSettingsPanel
          displayName={displayName}
          onDisplayNameChange={setDisplayName}
          avatarDataUrl={avatarDataUrl}
          onAvatarUpdated={(nextUrl, msg) => {
            setAvatarDataUrl(nextUrl);
            updateProfile({ avatarDataUrl: nextUrl });
            showStatus(msg);
          }}
          onError={showError}
        />

        <AppearanceSettingsPanel
          theme={theme}
          onThemeChange={setTheme}
          fontFamily={fontFamily}
          onFontFamilyChange={setFontFamily}
          fontSize={fontSize}
          onFontSizeChange={setFontSize}
          readingMeasure={readingMeasure}
          onReadingMeasureChange={setReadingMeasure}
          startupAnimation={startupAnimation}
          onStartupAnimationChange={setStartupAnimation}
          onReplayIntro={
            onReplayIntro
              ? () => {
                  onClose();
                  onReplayIntro();
                }
              : undefined
          }
        />

        <AiProviderSettingsPanel
          provider={provider}
          onProviderChange={handleProviderChange}
          endpoint={endpoint}
          onEndpointChange={(nextEp) => {
            setEndpoint(nextEp);
            setAiTouched(true);
            setConnectionTest({ status: 'idle' });
          }}
          apiKey={apiKey}
          onApiKeyChange={(nextKey) => {
            setApiKey(nextKey);
            setAiTouched(true);
            setConnectionTest({ status: 'idle' });
          }}
          showApiKey={showApiKey}
          onToggleShowApiKey={() => setShowApiKey((v) => !v)}
          model={model}
          onModelChange={(nextModel) => {
            setModel(nextModel);
            setAiTouched(true);
            setConnectionTest({ status: 'idle' });
          }}
          modelOptions={modelOptions}
          fetchingModels={fetchingModels}
          onFetchModels={() => void handleFetchModels()}
          connectionTest={connectionTest}
          onTestConnection={() => void handleTestConnection()}
          onApplyCustomTemplate={handleApplyCustomTemplate}
          onSwitchSuggestedProvider={handleSwitchSuggestedProvider}
          onClearAiConfig={handleClearAiConfig}
        />

        <button
          type="submit"
          className="w-full py-3.5 rounded-full nav-pill-orange text-black text-xs font-semibold active:scale-[0.99] transition-transform"
        >
          Save Settings
        </button>

        <VaultSecurityPanel
          security={db.profile.vaultSecurity}
          onEnableLock={enableVaultLock}
          onLockNow={() => {
            lockVault();
            onClose();
          }}
          onDisableLock={disableVaultLock}
          onStatus={showStatus}
          onError={showError}
        />

        <BackupExportPanel
          notesCount={activeNotes.length}
          foldersCount={activeFolders.length}
          attachmentsCount={attachments.length}
          exportJson={exportJson}
          importJson={importJson}
          exportZipBytes={exportZipBytes}
          importZipBytes={importZipBytes}
          importMarkdownFiles={importMarkdownFiles}
          onReset={handleResetAll}
          onStatus={showStatus}
          onError={showError}
        />

        <p className="text-center text-[10px] tracking-[0.18em] uppercase text-zinc-500 pt-2">
          Lax v1.2.3 · Local-First Encrypted Notes
        </p>
      </form>
    </div>
  );
}

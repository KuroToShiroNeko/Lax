import { CheckCircle2, Eye, EyeOff, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import {
  AI_PROVIDER_PRESETS,
  CUSTOM_ENDPOINT_TEMPLATES,
  detectApiKeyMismatch,
  type AiModelOption,
  type CustomEndpointTemplate,
} from '../../services/aiService';
import type { AiProviderId } from '../../types/lax';

const PROVIDER_ORDER: AiProviderId[] = [
  'openai',
  'anthropic',
  'grok',
  'gemini',
  'ollama',
  'custom',
];

export interface AiConnectionTestState {
  status: 'idle' | 'testing' | 'ok' | 'error';
  message?: string;
}

interface AiProviderSettingsPanelProps {
  provider: AiProviderId;
  onProviderChange: (nextProvider: AiProviderId) => void;
  endpoint: string;
  onEndpointChange: (endpoint: string) => void;
  apiKey: string;
  onApiKeyChange: (apiKey: string) => void;
  showApiKey: boolean;
  onToggleShowApiKey: () => void;
  model: string;
  onModelChange: (model: string) => void;
  modelOptions: AiModelOption[];
  fetchingModels: boolean;
  onFetchModels: () => void;
  connectionTest?: AiConnectionTestState;
  onTestConnection?: () => void;
  onApplyCustomTemplate?: (template: CustomEndpointTemplate) => void;
  onSwitchSuggestedProvider?: (
    suggestedProvider: AiProviderId,
    templateId?: string,
  ) => void;
  onClearAiConfig?: () => void;
}

export function AiProviderSettingsPanel({
  provider,
  onProviderChange,
  endpoint,
  onEndpointChange,
  apiKey,
  onApiKeyChange,
  showApiKey,
  onToggleShowApiKey,
  model,
  onModelChange,
  modelOptions,
  fetchingModels,
  onFetchModels,
  connectionTest,
  onTestConnection,
  onApplyCustomTemplate,
  onSwitchSuggestedProvider,
  onClearAiConfig,
}: AiProviderSettingsPanelProps) {
  const preset = AI_PROVIDER_PRESETS[provider];
  const mismatch = detectApiKeyMismatch(apiKey, provider);
  const canClear = Boolean(apiKey.trim() || (provider === 'custom' && endpoint.trim()));

  return (
    <section className="space-y-3 pt-2 border-t border-white/5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          AI Provider (BYOK / Local)
        </h3>
        <div className="flex items-center gap-2">
          {canClear && onClearAiConfig && (
            <button
              type="button"
              onClick={onClearAiConfig}
              className="text-[11px] text-zinc-400 hover:text-red-300"
            >
              Clear
            </button>
          )}
          <span className="text-[11px] text-zinc-500">Local only</span>
        </div>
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
              onClick={() => onProviderChange(id)}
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

      {provider === 'custom' && onApplyCustomTemplate && (
        <div className="space-y-1.5">
          <span className="text-[11px] text-zinc-400">Quick presets</span>
          <div className="flex flex-wrap gap-1.5">
            {CUSTOM_ENDPOINT_TEMPLATES.map((tpl) => {
              const selected =
                endpoint.trim().toLowerCase() === tpl.endpoint.toLowerCase();
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onApplyCustomTemplate(tpl)}
                  className={`px-3 py-1.5 rounded-full text-[11px] border transition-colors ${
                    selected
                      ? 'bg-white text-black font-semibold border-transparent'
                      : 'glass-pill text-zinc-300 border-white/10'
                  }`}
                >
                  {tpl.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {(preset.requiresKey || provider === 'custom') && (
        <div className="space-y-1.5">
          <div className="relative">
            <input
              type={showApiKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => onApiKeyChange(e.target.value.replace(/\s+/g, ''))}
              placeholder={
                preset.requiresKey
                  ? `${preset.name} API key (${preset.keyHint ?? 'required'})`
                  : preset.keyHint ?? 'API key (optional for LM Studio / LAN)'
              }
              aria-label="AI API key"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="w-full glass-pill rounded-2xl pl-4 pr-11 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
            />
            <button
              type="button"
              onClick={onToggleShowApiKey}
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

          {mismatch && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-[11px] text-amber-200"
            >
              <span>{mismatch.message}</span>
              {onSwitchSuggestedProvider && (
                <button
                  type="button"
                  onClick={() =>
                    onSwitchSuggestedProvider(
                      mismatch.suggestedProvider,
                      mismatch.suggestedTemplateId,
                    )
                  }
                  className="shrink-0 px-2.5 py-1 rounded-full bg-white text-black font-semibold text-[10px]"
                >
                  Switch
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {(provider === 'custom' || provider === 'ollama') && (
        <input
          type="url"
          value={endpoint}
          onChange={(e) => onEndpointChange(e.target.value)}
          placeholder={
            provider === 'ollama'
              ? 'Ollama URL (e.g. http://localhost:11434/v1)'
              : 'OpenAI-compatible Endpoint URL (https://... or http://...)'
          }
          aria-label="Endpoint URL"
          autoCapitalize="none"
          autoCorrect="off"
          className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
        />
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="settings-model-select"
            className="text-xs text-zinc-400"
          >
            Model
          </label>
          <div className="flex items-center gap-3">
            {onTestConnection && (
              <button
                type="button"
                onClick={onTestConnection}
                disabled={connectionTest?.status === 'testing'}
                className="inline-flex items-center gap-1 text-[11px] text-[#FF8C69] hover:underline disabled:opacity-50"
              >
                <Sparkles className="w-3 h-3" />
                {connectionTest?.status === 'testing'
                  ? 'Testing...'
                  : 'Test connection'}
              </button>
            )}
            <button
              type="button"
              onClick={onFetchModels}
              disabled={fetchingModels}
              className="inline-flex items-center gap-1 text-[11px] text-[#A78BFA] hover:underline disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${fetchingModels ? 'animate-spin' : ''}`}
              />
              {fetchingModels ? 'Fetching...' : 'Fetch live models'}
            </button>
          </div>
        </div>

        {modelOptions.length > 0 && (
          <select
            id="settings-model-select"
            value={model}
            onChange={(e) => onModelChange(e.target.value)}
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
          onChange={(e) => onModelChange(e.target.value)}
          placeholder={
            provider === 'custom'
              ? 'Required model ID (e.g. qwen3.8, qwen/qwen3.8-27b)...'
              : 'Or type any model ID...'
          }
          aria-label="Custom model ID"
          autoCapitalize="none"
          autoCorrect="off"
          className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
        />

        {connectionTest && connectionTest.status !== 'idle' && connectionTest.message && (
          <div
            role="status"
            className={`flex items-center gap-2 px-3 py-2 rounded-2xl text-[11px] border ${
              connectionTest.status === 'ok'
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                : connectionTest.status === 'error'
                  ? 'bg-red-500/15 border-red-400/30 text-red-200'
                  : 'glass-pill text-zinc-300 border-white/10'
            }`}
          >
            {connectionTest.status === 'ok' && (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            )}
            {connectionTest.status === 'error' && (
              <XCircle className="w-3.5 h-3.5 shrink-0 text-red-400" />
            )}
            <span className="break-words">{connectionTest.message}</span>
          </div>
        )}
      </div>
    </section>
  );
}

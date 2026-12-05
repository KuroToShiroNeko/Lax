import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import {
  AI_PROVIDER_PRESETS,
  type AiModelOption,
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
}: AiProviderSettingsPanelProps) {
  const preset = AI_PROVIDER_PRESETS[provider];

  return (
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

      {preset.requiresKey ? (
        <div className="relative">
          <input
            type={showApiKey ? 'text' : 'password'}
            value={apiKey}
            onChange={(e) => onApiKeyChange(e.target.value)}
            placeholder={`${preset.name} API key`}
            aria-label="AI API key"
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
      ) : (
        provider === 'custom' && (
          <div className="relative">
            <input
              type={showApiKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => onApiKeyChange(e.target.value)}
              placeholder="API key (optional for LM Studio / LAN servers)"
              aria-label="AI API key"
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
        )
      )}

      {(provider === 'custom' || provider === 'ollama') && (
        <input
          type="url"
          value={endpoint}
          onChange={(e) => onEndpointChange(e.target.value)}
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
              ? 'Required model ID (e.g. llama3, gpt-4o-mini)...'
              : 'Or type any model ID...'
          }
          aria-label="Custom model ID"
          className="w-full glass-pill rounded-2xl px-4 py-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-white/30"
        />
      </div>
    </section>
  );
}

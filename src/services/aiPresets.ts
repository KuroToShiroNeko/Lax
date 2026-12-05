import type { AiProviderConfig, AiProviderId } from '../types/lax';

export interface AiModelOption {
  id: string;
  label: string;
}

export interface AiProviderPreset {
  id: AiProviderId;
  name: string;
  defaultEndpoint: string;
  defaultModel: string;
  requiresKey: boolean;
  models: AiModelOption[];
}

export const AI_PROVIDER_PRESETS: Record<AiProviderId, AiProviderPreset> = {
  openai: {
    id: 'openai',
    name: 'OpenAI',
    defaultEndpoint: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5-mini',
    requiresKey: true,
    models: [
      { id: 'gpt-5.2', label: 'GPT-5.2' },
      { id: 'gpt-5.1', label: 'GPT-5.1' },
      { id: 'gpt-5', label: 'GPT-5' },
      { id: 'gpt-5-mini', label: 'GPT-5 Mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
    ],
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic',
    defaultEndpoint: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-4.5-sonnet',
    requiresKey: true,
    models: [
      { id: 'claude-4.5-sonnet', label: 'Claude 4.5 Sonnet' },
      { id: 'claude-4.5-opus', label: 'Claude 4.5 Opus' },
      { id: 'claude-4.5-haiku', label: 'Claude 4.5 Haiku' },
    ],
  },
  grok: {
    id: 'grok',
    name: 'Grok (xAI)',
    defaultEndpoint: 'https://api.x.ai/v1',
    defaultModel: 'grok-4.7',
    requiresKey: true,
    models: [
      { id: 'grok-4.7', label: 'Grok 4.7' },
      { id: 'grok-4.6', label: 'Grok 4.6' },
      { id: 'grok-4.3', label: 'Grok 4.3 (1M)' },
      { id: 'grok-4.20-reasoning', label: 'Grok 4.20 Reasoning' },
      { id: 'grok-4.20-non-reasoning', label: 'Grok 4.20 Fast' },
    ],
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-4-hydrogen',
    requiresKey: true,
    models: [
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
      { id: 'gemini-4-argon', label: 'Gemini 4 Argon' },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
      { id: 'gemini-3.1-pro', label: 'Gemini 3.1 Pro' },
    ],
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama / Local',
    defaultEndpoint: 'http://localhost:11434/v1',
    defaultModel: 'llama3.3',
    requiresKey: false,
    models: [
      { id: 'llama3.3', label: 'Llama 3.3 (Local)' },
      { id: 'qwen2.5:14b', label: 'Qwen 2.5 14B (Local)' },
      { id: 'mistral', label: 'Mistral (Local)' },
      { id: 'deepseek-r1', label: 'DeepSeek R1 (Local)' },
    ],
  },
  custom: {
    id: 'custom',
    name: 'Custom',
    defaultEndpoint: '',
    defaultModel: '',
    requiresKey: true,
    models: [],
  },
};

export class AiNotConfiguredError extends Error {
  constructor() {
    super(
      'No AI provider configured. Choose OpenAI, Anthropic, Grok, Gemini, or local Ollama in Settings.',
    );
    this.name = 'AiNotConfiguredError';
  }
}

export function resolveProviderId(
  config: Partial<AiProviderConfig> | null | undefined,
): AiProviderId {
  if (config?.provider && config.provider in AI_PROVIDER_PRESETS) {
    return config.provider;
  }
  const ep = config?.endpoint?.toLowerCase() ?? '';
  if (ep.includes('anthropic.com')) return 'anthropic';
  if (ep.includes('x.ai')) return 'grok';
  if (ep.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (ep.includes('localhost:11434') || ep.includes('127.0.0.1:11434')) {
    return 'ollama';
  }
  if (ep.includes('openai.com')) return 'openai';
  return 'custom';
}

export function isAiConfigured(
  config: Partial<AiProviderConfig> | null | undefined,
): config is AiProviderConfig {
  if (!config) return false;
  const provider = resolveProviderId(config);
  const preset = AI_PROVIDER_PRESETS[provider];
  if (preset.requiresKey && !config.apiKey?.trim()) return false;
  const endpoint = config.endpoint?.trim() || preset.defaultEndpoint;
  return Boolean(endpoint);
}

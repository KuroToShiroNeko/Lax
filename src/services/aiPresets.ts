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
  keyHint?: string;
  models: AiModelOption[];
}

export interface CustomEndpointTemplate {
  id: string;
  label: string;
  endpoint: string;
  defaultModel: string;
  needsKey: boolean;
  keyHint?: string;
}

export const CUSTOM_ENDPOINT_TEMPLATES: CustomEndpointTemplate[] = [
  {
    id: 'groq',
    label: 'Groq Cloud',
    endpoint: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    needsKey: true,
    keyHint: 'gsk_...',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4.1-mini',
    needsKey: true,
    keyHint: 'sk-or-...',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio',
    endpoint: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    needsKey: false,
  },
  {
    id: 'lan',
    label: 'LAN Server',
    endpoint: 'http://192.168.1.100:11434/v1',
    defaultModel: 'llama3.3',
    needsKey: false,
  },
];

export const AI_PROVIDER_PRESETS: Record<AiProviderId, AiProviderPreset> = {
  openai: {
    id: 'openai',
    name: 'OpenAI',
    defaultEndpoint: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    requiresKey: true,
    keyHint: 'sk-...',
    models: [
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' },
      { id: 'gpt-4o-mini', label: 'GPT-4o Mini' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'o4-mini', label: 'o4-mini (Reasoning)' },
    ],
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic',
    defaultEndpoint: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-5',
    requiresKey: true,
    keyHint: 'sk-ant-...',
    models: [
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet' },
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku' },
    ],
  },
  grok: {
    id: 'grok',
    name: 'Grok (xAI)',
    defaultEndpoint: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
    requiresKey: true,
    keyHint: 'xai-... (console.x.ai)',
    models: [
      { id: 'grok-3-mini', label: 'Grok 3 Mini' },
      { id: 'grok-3', label: 'Grok 3' },
      { id: 'grok-2-latest', label: 'Grok 2' },
    ],
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    requiresKey: true,
    keyHint: 'AIza... (aistudio.google.com)',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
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
    name: 'Custom / LAN',
    defaultEndpoint: '',
    defaultModel: '',
    requiresKey: false,
    keyHint: 'Optional API key (e.g. gsk_..., sk-or-...)',
    models: [],
  },
};

export interface ApiKeyMismatchHint {
  message: string;
  suggestedProvider: AiProviderId;
  suggestedTemplateId?: string;
}

export function detectApiKeyMismatch(
  rawKey: string,
  selectedProvider: AiProviderId,
): ApiKeyMismatchHint | null {
  const key = rawKey.trim();
  if (!key) return null;
  if (key.startsWith('AIza') && selectedProvider !== 'gemini') {
    return {
      message: 'This looks like a Google Gemini key (AIza...).',
      suggestedProvider: 'gemini',
    };
  }
  if (key.startsWith('xai-') && selectedProvider !== 'grok') {
    return {
      message: 'This looks like an xAI Grok key (xai-...).',
      suggestedProvider: 'grok',
    };
  }
  if (key.startsWith('sk-ant-') && selectedProvider !== 'anthropic') {
    return {
      message: 'This looks like an Anthropic Claude key (sk-ant-...).',
      suggestedProvider: 'anthropic',
    };
  }
  if (key.startsWith('gsk_') && selectedProvider !== 'custom') {
    return {
      message:
        'This looks like a Groq Cloud key (gsk_...), which uses Custom / LAN rather than Grok (xAI).',
      suggestedProvider: 'custom',
      suggestedTemplateId: 'groq',
    };
  }
  if (key.startsWith('sk-or-') && selectedProvider !== 'custom') {
    return {
      message: 'This looks like an OpenRouter key (sk-or-...).',
      suggestedProvider: 'custom',
      suggestedTemplateId: 'openrouter',
    };
  }
  return null;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super(
      'No AI provider configured. Choose OpenAI, Anthropic, Grok, Gemini, Ollama, or Custom in Settings.',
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
  const model = config.model?.trim() || preset.defaultModel;
  return Boolean(endpoint && model);
}

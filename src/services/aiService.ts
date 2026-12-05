import type { AiProviderConfig, AiProviderId, NoteRecord } from '../types/lax';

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

function buildNotesContext(notes: NoteRecord[]): string {
  if (notes.length === 0) {
    return 'The user currently has no saved notes.';
  }
  return notes
    .map(
      (n, i) =>
        `[${i + 1}] Title: [[${n.title}]]${n.category ? ` (${n.category})` : ''}\n${n.content}`,
    )
    .join('\n\n---\n\n');
}

const SYSTEM_INSTRUCTION =
  'You are Lax AI, a local-first personal notes assistant. Answer strictly from the provided Notes Context when referencing the user\'s notes, and ALWAYS cite referenced notes inline using exact [[Note Title]] wikilinks.';

const AI_REQUEST_TIMEOUT_MS = 30_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = AI_REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        `AI request timed out after ${Math.round(timeoutMs / 1000)}s.`,
      );
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function callGeminiGenerateContent(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  prompt: string;
  noteContext: string;
}): Promise<string> {
  const base = params.endpoint.trim().replace(/\/+$/, '');
  const modelId =
    params.model.trim() || AI_PROVIDER_PRESETS.gemini.defaultModel;
  const cleanModel = modelId.replace(/^models\//, '');
  const url = `${base}/models/${encodeURIComponent(cleanModel)}:generateContent`;

  const response = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': params.apiKey.trim(),
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_INSTRUCTION }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Notes Context:\n${params.noteContext}\n\nRequest:\n${params.prompt}`,
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `Gemini request failed (${response.status}): ${errorText || response.statusText}`,
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const reply = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();

  if (!reply) {
    throw new Error('Gemini returned an empty response.');
  }
  return reply;
}

async function callAnthropicMessages(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  prompt: string;
  noteContext: string;
}): Promise<string> {
  const base = params.endpoint.trim().replace(/\/+$/, '');
  const url = base.endsWith('/messages') ? base : `${base}/messages`;

  const response = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': params.apiKey.trim(),
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: params.model.trim() || AI_PROVIDER_PRESETS.anthropic.defaultModel,
      max_tokens: 1536,
      system: SYSTEM_INSTRUCTION,
      messages: [
        {
          role: 'user',
          content: `Notes Context:\n${params.noteContext}\n\nRequest:\n${params.prompt}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `Anthropic request failed (${response.status}): ${errorText || response.statusText}`,
    );
  }

  const payload = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };

  const reply = payload.content
    ?.filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
    .trim();

  if (!reply) {
    throw new Error('Anthropic returned an empty response.');
  }
  return reply;
}

async function callOpenAiCompatibleChat(params: {
  providerLabel: string;
  endpoint: string;
  apiKey: string;
  model: string;
  prompt: string;
  noteContext: string;
}): Promise<string> {
  const trimmedEndpoint = params.endpoint.trim().replace(/\/+$/, '');
  const url = trimmedEndpoint.endsWith('/chat/completions')
    ? trimmedEndpoint
    : `${trimmedEndpoint}/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (params.apiKey.trim()) {
    headers.Authorization = `Bearer ${params.apiKey.trim()}`;
  }

  const response = await fetchWithTimeout(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: params.model.trim(),
      messages: [
        { role: 'system', content: SYSTEM_INSTRUCTION },
        {
          role: 'user',
          content: `Notes Context:\n${params.noteContext}\n\nRequest:\n${params.prompt}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `${params.providerLabel} request failed (${response.status}): ${errorText || response.statusText}`,
    );
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const reply = payload.choices?.[0]?.message?.content?.trim();
  if (!reply) {
    throw new Error(`${params.providerLabel} returned an empty response.`);
  }
  return reply;
}

export async function askLaxAi(params: {
  prompt: string;
  notes: NoteRecord[];
  config: Partial<AiProviderConfig> | null | undefined;
}): Promise<string> {
  const { prompt, notes, config } = params;
  if (!isAiConfigured(config)) {
    throw new AiNotConfiguredError();
  }

  const provider = resolveProviderId(config);
  const preset = AI_PROVIDER_PRESETS[provider];
  const endpoint = config.endpoint.trim() || preset.defaultEndpoint;
  const model = config.model.trim() || preset.defaultModel;
  const noteContext = buildNotesContext(notes);

  if (provider === 'gemini') {
    return callGeminiGenerateContent({
      endpoint,
      apiKey: config.apiKey,
      model,
      prompt,
      noteContext,
    });
  }

  if (provider === 'anthropic') {
    return callAnthropicMessages({
      endpoint,
      apiKey: config.apiKey,
      model,
      prompt,
      noteContext,
    });
  }

  return callOpenAiCompatibleChat({
    providerLabel: preset.name,
    endpoint,
    apiKey: config.apiKey,
    model,
    prompt,
    noteContext,
  });
}

export async function fetchAvailableModels(params: {
  provider: AiProviderId;
  endpoint: string;
  apiKey: string;
}): Promise<AiModelOption[]> {
  const preset = AI_PROVIDER_PRESETS[params.provider];
  const apiKey = params.apiKey.trim();
  if (preset.requiresKey && !apiKey) {
    throw new Error('Enter your API key first to fetch live models.');
  }

  const base = (params.endpoint.trim() || preset.defaultEndpoint).replace(
    /\/+$/,
    '',
  );
  if (!base) {
    throw new Error('Enter an endpoint URL first.');
  }

  if (params.provider === 'gemini') {
    const response = await fetchWithTimeout(`${base}/models`, {
      headers: { 'x-goog-api-key': apiKey },
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `Failed to fetch Gemini models (${response.status}): ${text || response.statusText}`,
      );
    }
    const data = (await response.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        supportedGenerationMethods?: string[];
      }>;
    };

    const models = (data.models ?? [])
      .filter(
        (m) =>
          m.name &&
          m.supportedGenerationMethods?.includes('generateContent') &&
          !/^models\/gemini-(1\.|2\.0|2\.5)/i.test(m.name),
      )
      .map((m) => {
        const id = (m.name ?? '').replace(/^models\//, '');
        return { id, label: m.displayName ? `${m.displayName} (${id})` : id };
      });

    return models.length > 0 ? models : preset.models;
  }

  if (params.provider === 'anthropic') {
    const response = await fetchWithTimeout(`${base}/models`, {
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `Failed to fetch Anthropic models (${response.status}): ${text || response.statusText}`,
      );
    }
    const data = (await response.json()) as {
      data?: Array<{ id?: string; display_name?: string }>;
    };
    const models = (data.data ?? [])
      .filter((m) => m.id)
      .map((m) => ({
        id: m.id!,
        label: m.display_name ? `${m.display_name} (${m.id})` : m.id!,
      }));
    return models.length > 0 ? models : preset.models;
  }

  const modelsUrl = base.endsWith('/chat/completions')
    ? base.replace(/\/chat\/completions$/, '/models')
    : `${base}/models`;

  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const response = await fetchWithTimeout(modelsUrl, { headers });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(
      `Failed to fetch ${preset.name} models (${response.status}): ${text || response.statusText}`,
    );
  }

  const data = (await response.json()) as {
    data?: Array<{ id?: string }>;
  };

  const ignoredPattern =
    /(embedding|whisper|tts|dall-e|moderation|realtime|transcribe|imagine|image|video|sora|babbage|davinci)/i;

  const ids = (data.data ?? [])
    .map((item) => item.id?.trim() ?? '')
    .filter((id) => id && !ignoredPattern.test(id))
    .sort((a, b) => b.localeCompare(a));

  const unique = Array.from(new Set(ids)).map((id) => ({ id, label: id }));
  return unique.length > 0 ? unique : preset.models;
}

export function compileNotesIntoOutline(notes: NoteRecord[]): {
  title: string;
  content: string;
} {
  if (notes.length === 0) {
    throw new Error('Select at least one note to combine.');
  }
  const title =
    notes.length === 1
      ? `Summary: ${notes[0].title}`
      : `Combined Notes (${notes.length})`;
  const content = notes
    .map((n) => {
      const header = `## [[${n.title}]]${n.category ? ` [${n.category}]` : ''}`;
      return `${header}\n${n.content || '(Empty note)'}`;
    })
    .join('\n\n');
  return { title, content };
}

export function compilePodcastScriptFromNotes(notes: NoteRecord[]): {
  title: string;
  script: string;
} {
  if (notes.length === 0) {
    throw new Error('Select at least one note to create a podcast.');
  }
  const title =
    notes.length === 1
      ? notes[0].title
      : `${notes[0].title} + ${notes.length - 1} more`;
  const segments = notes.map((note, idx) => {
    const body = note.content.trim() || 'No written content in this note.';
    return `Segment ${idx + 1}: ${note.title}.\n${body}`;
  });
  return {
    title,
    script: segments.join('\n\n'),
  };
}

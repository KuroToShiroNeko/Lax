import {
  AI_PROVIDER_PRESETS,
  type AiModelOption,
} from './aiPresets';
import { AI_SYSTEM_INSTRUCTION } from './aiContext';
import type { AiProviderId } from '../types/lax';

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

async function fetchJsonOrThrow<T>(
  url: string,
  init: RequestInit,
  errorPrefix: string,
): Promise<T> {
  const response = await fetchWithTimeout(url, init);
  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `${errorPrefix} (${response.status}): ${errorText || response.statusText}`,
    );
  }
  return (await response.json()) as T;
}

export interface ProviderChatParams {
  endpoint: string;
  apiKey: string;
  model: string;
  prompt: string;
  noteContext: string;
}

export async function callGeminiGenerateContent(
  params: ProviderChatParams,
): Promise<string> {
  const base = params.endpoint.trim().replace(/\/+$/, '');
  const modelId =
    params.model.trim() || AI_PROVIDER_PRESETS.gemini.defaultModel;
  const cleanModel = modelId.replace(/^models\//, '');
  const url = `${base}/models/${encodeURIComponent(cleanModel)}:generateContent`;

  const payload = await fetchJsonOrThrow<{
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  }>(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey.trim(),
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: AI_SYSTEM_INSTRUCTION }] },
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
    },
    'Gemini request failed',
  );

  const reply = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();
  if (!reply) throw new Error('Gemini returned an empty response.');
  return reply;
}

export async function callAnthropicMessages(
  params: ProviderChatParams,
): Promise<string> {
  const base = params.endpoint.trim().replace(/\/+$/, '');
  const url = base.endsWith('/messages') ? base : `${base}/messages`;

  const payload = await fetchJsonOrThrow<{
    content?: Array<{ type?: string; text?: string }>;
  }>(
    url,
    {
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
        system: AI_SYSTEM_INSTRUCTION,
        messages: [
          {
            role: 'user',
            content: `Notes Context:\n${params.noteContext}\n\nRequest:\n${params.prompt}`,
          },
        ],
      }),
    },
    'Anthropic request failed',
  );

  const reply = payload.content
    ?.filter((block) => block.type === 'text')
    .map((block) => block.text ?? '')
    .join('')
    .trim();
  if (!reply) throw new Error('Anthropic returned an empty response.');
  return reply;
}

export async function callOpenAiCompatibleChat(
  params: ProviderChatParams & { providerLabel: string },
): Promise<string> {
  const trimmedEndpoint = params.endpoint.trim().replace(/\/+$/, '');
  const url = trimmedEndpoint.endsWith('/chat/completions')
    ? trimmedEndpoint
    : `${trimmedEndpoint}/chat/completions`;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.apiKey.trim()) {
    headers.Authorization = `Bearer ${params.apiKey.trim()}`;
  }

  const payload = await fetchJsonOrThrow<{
    choices?: Array<{ message?: { content?: string } }>;
  }>(
    url,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: params.model.trim(),
        messages: [
          { role: 'system', content: AI_SYSTEM_INSTRUCTION },
          {
            role: 'user',
            content: `Notes Context:\n${params.noteContext}\n\nRequest:\n${params.prompt}`,
          },
        ],
      }),
    },
    `${params.providerLabel} request failed`,
  );

  const reply = payload.choices?.[0]?.message?.content?.trim();
  if (!reply) {
    throw new Error(`${params.providerLabel} returned an empty response.`);
  }
  return reply;
}

export async function fetchProviderModels(params: {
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
    const data = await fetchJsonOrThrow<{
      models?: Array<{
        name?: string;
        displayName?: string;
        supportedGenerationMethods?: string[];
      }>;
    }>(
      `${base}/models`,
      { headers: { 'x-goog-api-key': apiKey } },
      'Failed to fetch Gemini models',
    );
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
    const data = await fetchJsonOrThrow<{
      data?: Array<{ id?: string; display_name?: string }>;
    }>(
      `${base}/models`,
      {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
      },
      'Failed to fetch Anthropic models',
    );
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

  const data = await fetchJsonOrThrow<{ data?: Array<{ id?: string }> }>(
    modelsUrl,
    { headers },
    `Failed to fetch ${preset.name} models`,
  );

  const ignoredPattern =
    /(embedding|whisper|tts|dall-e|moderation|realtime|transcribe|imagine|image|video|sora|babbage|davinci)/i;
  const ids = (data.data ?? [])
    .map((item) => item.id?.trim() ?? '')
    .filter((id) => id && !ignoredPattern.test(id))
    .sort((a, b) => b.localeCompare(a));
  const unique = Array.from(new Set(ids)).map((id) => ({ id, label: id }));
  return unique.length > 0 ? unique : preset.models;
}

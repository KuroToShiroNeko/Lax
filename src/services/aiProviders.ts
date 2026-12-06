import { AI_PROVIDER_PRESETS, type AiModelOption } from './aiPresets';
import { AI_SYSTEM_INSTRUCTION } from './aiContext';
import {
  LAX_AGENT_TOOLS,
  executeAgentToolCall,
  type AgentToolContext,
  type AgentToolExecutionLog,
} from './aiTools';
import type { AiProviderId } from '../types/lax';

const AI_REQUEST_TIMEOUT_MS = 90_000;
const MAX_TOOL_ROUNDS = 4;

export interface ChatTurnMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ImageAttachmentPayload {
  mimeType: string;
  dataBase64: string;
}

export interface ProviderChatParams {
  provider?: AiProviderId;
  endpoint: string;
  apiKey: string;
  model: string;
  prompt: string;
  noteContext: string;
  history?: ChatTurnMessage[];
  imageAttachment?: ImageAttachmentPayload;
  toolContext?: AgentToolContext;
  actionsLog?: AgentToolExecutionLog[];
}

export function normalizeOpenAiCompatibleBaseUrl(
  rawEndpoint: string,
  provider?: AiProviderId,
): string {
  const base = rawEndpoint.trim().replace(/\/+$/, '');
  if (!base) return base;
  const looksLikeOllama =
    provider === 'ollama' || /:11434\b/i.test(base);
  if (
    looksLikeOllama &&
    !/\/v1(?:\/(?:chat\/completions|models))?$/i.test(base) &&
    !/\/(?:chat\/completions|models)$/i.test(base)
  ) {
    return `${base}/v1`;
  }
  return base;
}

function splitDataUrl(dataBase64: string, fallbackMime: string): {
  mimeType: string;
  pureBase64: string;
} {
  const match = dataBase64.match(/^data:([^;]+);base64,(.*)$/s);
  if (match) {
    return { mimeType: match[1] || fallbackMime, pureBase64: match[2] };
  }
  return { mimeType: fallbackMime, pureBase64: dataBase64 };
}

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

function extractCleanProviderErrorMessage(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = JSON.parse(trimmed) as {
      error?: string | { message?: string };
      message?: string;
      detail?: string;
    } | null;
    if (parsed && typeof parsed === 'object') {
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
      if (
        parsed.error &&
        typeof parsed.error === 'object' &&
        typeof parsed.error.message === 'string' &&
        parsed.error.message.trim()
      ) {
        return parsed.error.message.trim();
      }
      if (typeof parsed.message === 'string' && parsed.message.trim()) {
        return parsed.message.trim();
      }
      if (typeof parsed.detail === 'string' && parsed.detail.trim()) {
        return parsed.detail.trim();
      }
    }
  } catch {
    // Use plain text fallback
  }
  return trimmed;
}

async function fetchJsonOrThrow<T>(
  url: string,
  init: RequestInit,
  errorPrefix: string,
): Promise<T> {
  const response = await fetchWithTimeout(url, init);
  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    const cleanMsg = extractCleanProviderErrorMessage(
      errorText,
      response.statusText,
    );
    throw new Error(`${errorPrefix} (${response.status}): ${cleanMsg}`);
  }
  return (await response.json()) as T;
}

export async function callGeminiGenerateContent(
  params: ProviderChatParams,
): Promise<string> {
  const base = params.endpoint.trim().replace(/\/+$/, '');
  const modelId =
    params.model.trim() || AI_PROVIDER_PRESETS.gemini.defaultModel;
  const cleanModel = modelId.replace(/^models\//, '');
  const url = `${base}/models/${encodeURIComponent(cleanModel)}:generateContent`;

  type GeminiPart = {
    text?: string;
    inlineData?: { mimeType: string; data: string };
    functionCall?: { name: string; args?: Record<string, unknown> };
    functionResponse?: { name: string; response: Record<string, unknown> };
  };
  type GeminiContent = { role: 'user' | 'model' | 'function'; parts: GeminiPart[] };

  const historyTurns: GeminiContent[] = (params.history ?? []).map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));

  const currentParts: GeminiPart[] = [
    {
      text: `Notes Context:\n${params.noteContext}\n\nRequest:\n${params.prompt}`,
    },
  ];
  if (params.imageAttachment) {
    const { mimeType, pureBase64 } = splitDataUrl(
      params.imageAttachment.dataBase64,
      params.imageAttachment.mimeType,
    );
    currentParts.push({ inlineData: { mimeType, data: pureBase64 } });
  }

  const contents: GeminiContent[] = [
    ...historyTurns,
    { role: 'user', parts: currentParts },
  ];

  const enableTools = Boolean(params.toolContext && !params.imageAttachment);
  const actionsLog = params.actionsLog ?? [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const bodyObj: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: AI_SYSTEM_INSTRUCTION }] },
      contents,
    };
    if (enableTools && round < MAX_TOOL_ROUNDS) {
      bodyObj.tools = [{ functionDeclarations: LAX_AGENT_TOOLS }];
    }

    const payload = await fetchJsonOrThrow<{
      candidates?: Array<{
        content?: { parts?: GeminiPart[] };
      }>;
    }>(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': params.apiKey.trim(),
        },
        body: JSON.stringify(bodyObj),
      },
      'Gemini request failed',
    );

    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    const functionCalls = parts
      .map((p) => p.functionCall)
      .filter((fc): fc is { name: string; args?: Record<string, unknown> } =>
        Boolean(fc?.name),
      );

    if (
      enableTools &&
      params.toolContext &&
      functionCalls.length > 0 &&
      round < MAX_TOOL_ROUNDS
    ) {
      contents.push({ role: 'model', parts });
      const responseParts: GeminiPart[] = functionCalls.map((fc) => ({
        functionResponse: {
          name: fc.name,
          response: executeAgentToolCall(
            fc.name,
            fc.args ?? {},
            params.toolContext!,
            actionsLog,
          ),
        },
      }));
      contents.push({ role: 'function', parts: responseParts });
      continue;
    }

    const reply = parts
      .map((part) => part.text ?? '')
      .join('')
      .trim();
    if (!reply) throw new Error('Gemini returned an empty response.');
    return reply;
  }

  throw new Error('Gemini tool execution exceeded maximum steps.');
}

export async function callAnthropicMessages(
  params: ProviderChatParams,
): Promise<string> {
  const base = params.endpoint.trim().replace(/\/+$/, '');
  const url = base.endsWith('/messages') ? base : `${base}/messages`;

  type AnthropicBlock =
    | { type: 'text'; text: string }
    | {
        type: 'image';
        source: { type: 'base64'; media_type: string; data: string };
      }
    | {
        type: 'tool_use';
        id: string;
        name: string;
        input: Record<string, unknown>;
      }
    | { type: 'tool_result'; tool_use_id: string; content: string };

  type AnthropicMessage = {
    role: 'user' | 'assistant';
    content: string | AnthropicBlock[];
  };

  const messages: AnthropicMessage[] = (params.history ?? []).map((msg) => ({
    role: msg.role,
    content: msg.content,
  }));

  const currentBlocks: AnthropicBlock[] = [
    {
      type: 'text',
      text: `Notes Context:\n${params.noteContext}\n\nRequest:\n${params.prompt}`,
    },
  ];
  if (params.imageAttachment) {
    const { mimeType, pureBase64 } = splitDataUrl(
      params.imageAttachment.dataBase64,
      params.imageAttachment.mimeType,
    );
    currentBlocks.push({
      type: 'image',
      source: { type: 'base64', media_type: mimeType, data: pureBase64 },
    });
  }
  messages.push({ role: 'user', content: currentBlocks });

  const enableTools = Boolean(params.toolContext && !params.imageAttachment);
  const actionsLog = params.actionsLog ?? [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const bodyObj: Record<string, unknown> = {
      model: params.model.trim() || AI_PROVIDER_PRESETS.anthropic.defaultModel,
      max_tokens: 1536,
      system: AI_SYSTEM_INSTRUCTION,
      messages,
    };
    if (enableTools && round < MAX_TOOL_ROUNDS) {
      bodyObj.tools = LAX_AGENT_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }));
    }

    const payload = await fetchJsonOrThrow<{
      content?: AnthropicBlock[];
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
        body: JSON.stringify(bodyObj),
      },
      'Anthropic request failed',
    );

    const blocks = payload.content ?? [];
    const toolUses = blocks.filter(
      (b): b is Extract<AnthropicBlock, { type: 'tool_use' }> =>
        b.type === 'tool_use',
    );

    if (
      enableTools &&
      params.toolContext &&
      toolUses.length > 0 &&
      round < MAX_TOOL_ROUNDS
    ) {
      messages.push({ role: 'assistant', content: blocks });
      messages.push({
        role: 'user',
        content: toolUses.map((tu) => ({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: JSON.stringify(
            executeAgentToolCall(
              tu.name,
              tu.input ?? {},
              params.toolContext!,
              actionsLog,
            ),
          ),
        })),
      });
      continue;
    }

    const reply = blocks
      .filter((b): b is Extract<AnthropicBlock, { type: 'text' }> => b.type === 'text')
      .map((block) => block.text ?? '')
      .join('')
      .trim();
    if (!reply) throw new Error('Anthropic returned an empty response.');
    return reply;
  }

  throw new Error('Anthropic tool execution exceeded maximum steps.');
}

export async function callOpenAiCompatibleChat(
  params: ProviderChatParams & { providerLabel: string },
): Promise<string> {
  const trimmedEndpoint = normalizeOpenAiCompatibleBaseUrl(
    params.endpoint,
    params.provider,
  );
  const url = trimmedEndpoint.endsWith('/chat/completions')
    ? trimmedEndpoint
    : `${trimmedEndpoint}/chat/completions`;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.apiKey.trim()) {
    headers.Authorization = `Bearer ${params.apiKey.trim()}`;
  }

  type OpenAiToolCall = {
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  };
  type OpenAiMessage = {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content:
      | string
      | Array<
          | { type: 'text'; text: string }
          | { type: 'image_url'; image_url: { url: string } }
        >;
    tool_calls?: OpenAiToolCall[];
    tool_call_id?: string;
  };

  const messages: OpenAiMessage[] = [
    { role: 'system', content: AI_SYSTEM_INSTRUCTION },
    ...(params.history ?? []).map((msg) => ({
      role: msg.role,
      content: msg.content,
    })),
  ];

  if (params.imageAttachment) {
    messages.push({
      role: 'user',
      content: [
        {
          type: 'text',
          text: `Notes Context:\n${params.noteContext}\n\nRequest:\n${params.prompt}`,
        },
        {
          type: 'image_url',
          image_url: { url: params.imageAttachment.dataBase64 },
        },
      ],
    });
  } else {
    messages.push({
      role: 'user',
      content: `Notes Context:\n${params.noteContext}\n\nRequest:\n${params.prompt}`,
    });
  }

  let allowTools = Boolean(params.toolContext && !params.imageAttachment);
  const actionsLog = params.actionsLog ?? [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const bodyObj: Record<string, unknown> = {
      model: params.model.trim(),
      messages,
    };
    if (allowTools && round < MAX_TOOL_ROUNDS) {
      bodyObj.tools = LAX_AGENT_TOOLS.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }

    let payload: {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: OpenAiToolCall[];
        };
      }>;
    };
    try {
      payload = await fetchJsonOrThrow(
        url,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(bodyObj),
        },
        `${params.providerLabel} request failed`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (allowTools && /\b(400|422)\b/.test(msg) && /(tool|function)/i.test(msg)) {
        allowTools = false;
        continue;
      }
      throw err;
    }

    const choiceMsg = payload.choices?.[0]?.message;
    const toolCalls = choiceMsg?.tool_calls ?? [];

    if (
      allowTools &&
      params.toolContext &&
      toolCalls.length > 0 &&
      round < MAX_TOOL_ROUNDS
    ) {
      messages.push({
        role: 'assistant',
        content: choiceMsg?.content ?? '',
        tool_calls: toolCalls,
      });
      for (const tc of toolCalls) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.function.arguments || '{}') as Record<
            string,
            unknown
          >;
        } catch {
          parsedArgs = {};
        }
        const toolResult = executeAgentToolCall(
          tc.function.name,
          parsedArgs,
          params.toolContext,
          actionsLog,
        );
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(toolResult),
        });
      }
      continue;
    }

    const reply = choiceMsg?.content?.trim();
    if (!reply) {
      throw new Error(`${params.providerLabel} returned an empty response.`);
    }
    return reply;
  }

  throw new Error(`${params.providerLabel} tool execution exceeded maximum steps.`);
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
    const nonChatPattern = /(imagen|veo|embedding|aqa)/i;
    const deprecatedGeminiPattern =
      /^(?:gemini-(?:1\.|2\.0|2\.5|4-argon))/i;
    const rawModels = (data.models ?? [])
      .filter(
        (m) =>
          m.name &&
          m.supportedGenerationMethods?.includes('generateContent') &&
          !nonChatPattern.test(m.name),
      )
      .map((m) => {
        const id = (m.name ?? '').replace(/^models\//, '');
        return { id, label: m.displayName ? `${m.displayName} (${id})` : id };
      });
    const currentOnly = rawModels.filter(
      (m) => !deprecatedGeminiPattern.test(m.id),
    );
    const models = currentOnly.length > 0 ? currentOnly : rawModels;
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
    const deprecatedAnthropicPattern =
      /^(?:claude-(?:3-|4-|4\.5|sonnet-4|opus-4|haiku-4))/i;
    const rawModels = (data.data ?? [])
      .filter((m) => m.id)
      .map((m) => ({
        id: m.id!,
        label: m.display_name ? `${m.display_name} (${m.id})` : m.id!,
      }));
    const currentOnly = rawModels.filter(
      (m) => !deprecatedAnthropicPattern.test(m.id),
    );
    const models = currentOnly.length > 0 ? currentOnly : rawModels;
    return models.length > 0 ? models : preset.models;
  }

  const openAiBase = normalizeOpenAiCompatibleBaseUrl(base, params.provider);
  const modelsUrl = openAiBase.endsWith('/chat/completions')
    ? openAiBase.replace(/\/chat\/completions$/, '/models')
    : `${openAiBase}/models`;
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const data = await fetchJsonOrThrow<{ data?: Array<{ id?: string }> }>(
    modelsUrl,
    { headers },
    `Failed to fetch ${preset.name} models`,
  );

  const ignoredPattern =
    /(embedding|whisper|tts|dall-e|moderation|realtime|transcribe|imagine|image|video|sora|babbage|davinci)/i;
  const deprecatedCloudPattern =
    params.provider === 'openai'
      ? /^(?:gpt-3\.5|gpt-4(?!\.5)?$|gpt-4-|gpt-4o|gpt-4\.1|gpt-5(?!\.4)|o1|o3|o4-mini)/i
      : params.provider === 'grok'
        ? /^(?:grok-(?:beta|2|3|4-0709|4-fast|code-fast))/i
        : null;

  const ids = (data.data ?? [])
    .map((item) => item.id?.trim() ?? '')
    .filter((id) => id && !ignoredPattern.test(id))
    .sort((a, b) => b.localeCompare(a));
  const filteredIds = deprecatedCloudPattern
    ? ids.filter((id) => !deprecatedCloudPattern.test(id))
    : ids;
  const effectiveIds = filteredIds.length > 0 ? filteredIds : ids;
  const unique = Array.from(new Set(effectiveIds)).map((id) => ({
    id,
    label: id,
  }));
  return unique.length > 0 ? unique : preset.models;
}

export async function testAiConnection(params: {
  provider: AiProviderId;
  endpoint: string;
  apiKey: string;
  model: string;
}): Promise<{ ok: true; latencyMs: number; model: string }> {
  const preset = AI_PROVIDER_PRESETS[params.provider];
  const apiKey = params.apiKey.trim();
  const endpoint = params.endpoint.trim() || preset.defaultEndpoint;
  const model = params.model.trim() || preset.defaultModel;

  if (preset.requiresKey && !apiKey) {
    throw new Error(`Enter your ${preset.name} API key first.`);
  }
  if (!endpoint) {
    throw new Error('Enter an API endpoint URL first.');
  }
  if (!model) {
    throw new Error('Enter a model ID first.');
  }

  const start = Date.now();
  const testParams: ProviderChatParams = {
    provider: params.provider,
    endpoint,
    apiKey,
    model,
    prompt: 'Reply with OK.',
    noteContext: 'Connection check.',
  };

  if (params.provider === 'gemini') {
    await callGeminiGenerateContent(testParams);
  } else if (params.provider === 'anthropic') {
    await callAnthropicMessages(testParams);
  } else {
    await callOpenAiCompatibleChat({
      ...testParams,
      providerLabel: preset.name,
    });
  }

  return {
    ok: true,
    latencyMs: Math.max(1, Date.now() - start),
    model,
  };
}

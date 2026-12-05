import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_PROVIDER_PRESETS,
  askLaxAi,
  isAiConfigured,
  resolveProviderId,
} from './aiService';

describe('aiService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('provides fresh models for OpenAI, Grok, and Gemini without legacy 2/2.5 defaults', () => {
    expect(AI_PROVIDER_PRESETS.openai.models.map((m) => m.id)).toContain('gpt-5.2');
    expect(AI_PROVIDER_PRESETS.grok.models.map((m) => m.id)).toContain('grok-4.7');
    expect(AI_PROVIDER_PRESETS.gemini.models.map((m) => m.id)).toContain(
      'gemini-4-hydrogen',
    );
    expect(
      AI_PROVIDER_PRESETS.gemini.models.some((m) => /gemini-2/i.test(m.id)),
    ).toBe(false);
  });

  it('resolves provider ids and calls Gemini native generateContent endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Gemini summary' }] } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const config = {
      provider: 'gemini' as const,
      endpoint: AI_PROVIDER_PRESETS.gemini.defaultEndpoint,
      apiKey: 'AIza-test-key',
      model: 'gemini-4-hydrogen',
    };

    expect(isAiConfigured(config)).toBe(true);
    expect(resolveProviderId(config)).toBe('gemini');

    const reply = await askLaxAi({
      prompt: 'Summarize',
      notes: [],
      config,
    });

    expect(reply).toBe('Gemini summary');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'x-goog-api-key': 'AIza-test-key' }),
      }),
    );
  });

  it('calls xAI Grok chat completions endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Grok reply' } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const reply = await askLaxAi({
      prompt: 'Hello',
      notes: [],
      config: {
        provider: 'grok',
        endpoint: AI_PROVIDER_PRESETS.grok.defaultEndpoint,
        apiKey: 'xai-test-key',
        model: 'grok-4.7',
      },
    });

    expect(reply).toBe('Grok reply');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.x.ai/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer xai-test-key',
        }),
      }),
    );
  });

  it('calls Anthropic native Messages API and allows local Ollama without API key', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          content: [{ type: 'text', text: 'Anthropic reply [[Note A]]' }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'Local Ollama reply' } }],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const anthropicReply = await askLaxAi({
      prompt: 'Analyze',
      notes: [],
      config: {
        provider: 'anthropic',
        endpoint: AI_PROVIDER_PRESETS.anthropic.defaultEndpoint,
        apiKey: 'sk-ant-test',
        model: 'claude-4.5-sonnet',
      },
    });
    expect(anthropicReply).toContain('Anthropic reply');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://api.anthropic.com/v1/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'x-api-key': 'sk-ant-test' }),
      }),
    );

    const ollamaConfig = {
      provider: 'ollama' as const,
      endpoint: AI_PROVIDER_PRESETS.ollama.defaultEndpoint,
      apiKey: '',
      model: 'llama3.3',
    };
    expect(isAiConfigured(ollamaConfig)).toBe(true);
    const ollamaReply = await askLaxAi({
      prompt: 'Hello local',
      notes: [],
      config: ollamaConfig,
    });
    expect(ollamaReply).toBe('Local Ollama reply');
  });
});

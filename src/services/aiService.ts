import {
  AI_PROVIDER_PRESETS,
  AiNotConfiguredError,
  isAiConfigured,
  resolveProviderId,
} from './aiPresets';
import { selectBoundedNotesContext } from './aiContext';
import {
  callAnthropicMessages,
  callGeminiGenerateContent,
  callOpenAiCompatibleChat,
  fetchProviderModels,
} from './aiProviders';
import type { VaultSearchIndex } from '../search/vaultIndex';
import type { AiProviderConfig, NoteRecord } from '../types/lax';

export {
  AI_PROVIDER_PRESETS,
  AiNotConfiguredError,
  isAiConfigured,
  resolveProviderId,
  type AiModelOption,
  type AiProviderPreset,
} from './aiPresets';
export { selectBoundedNotesContext } from './aiContext';
export {
  compileNotesIntoOutline,
  compilePodcastScriptFromNotes,
} from './contentCompilers';
export { fetchProviderModels as fetchAvailableModels } from './aiProviders';

export async function askLaxAi(params: {
  prompt: string;
  notes: NoteRecord[];
  config: Partial<AiProviderConfig> | null | undefined;
  index?: VaultSearchIndex;
}): Promise<string> {
  const { prompt, notes, config, index } = params;
  if (!isAiConfigured(config)) {
    throw new AiNotConfiguredError();
  }

  const provider = resolveProviderId(config);
  const preset = AI_PROVIDER_PRESETS[provider];
  const endpoint = config.endpoint.trim() || preset.defaultEndpoint;
  const model = config.model.trim() || preset.defaultModel;
  const { formattedContext: noteContext } = selectBoundedNotesContext({
    prompt,
    notes,
    index,
  });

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

export const _internalFetchModels = fetchProviderModels;

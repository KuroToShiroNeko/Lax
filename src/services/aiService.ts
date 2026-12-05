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
  type ChatTurnMessage,
  type ImageAttachmentPayload,
} from './aiProviders';
import type { AgentToolContext, AgentToolExecutionLog } from './aiTools';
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
export type {
  AgentPendingProposal,
  AgentToolContext,
  AgentToolExecutionLog,
} from './aiTools';
export type { ChatTurnMessage, ImageAttachmentPayload } from './aiProviders';

export async function askLaxAi(params: {
  prompt: string;
  notes: NoteRecord[];
  config: Partial<AiProviderConfig> | null | undefined;
  index?: VaultSearchIndex;
  history?: ChatTurnMessage[];
  imageAttachment?: ImageAttachmentPayload;
  toolContext?: AgentToolContext;
  actionsLog?: AgentToolExecutionLog[];
}): Promise<string> {
  const {
    prompt,
    notes,
    config,
    index,
    history,
    imageAttachment,
    toolContext,
    actionsLog,
  } = params;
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
      history,
      imageAttachment,
      toolContext,
      actionsLog,
    });
  }

  if (provider === 'anthropic') {
    return callAnthropicMessages({
      endpoint,
      apiKey: config.apiKey,
      model,
      prompt,
      noteContext,
      history,
      imageAttachment,
      toolContext,
      actionsLog,
    });
  }

  return callOpenAiCompatibleChat({
    providerLabel: preset.name,
    endpoint,
    apiKey: config.apiKey,
    model,
    prompt,
    noteContext,
    history,
    imageAttachment,
    toolContext,
    actionsLog,
  });
}

export const _internalFetchModels = fetchProviderModels;

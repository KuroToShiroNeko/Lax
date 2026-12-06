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
import type {
  AiProviderConfig,
  AttachmentRecord,
  NoteRecord,
} from '../types/lax';

export {
  AI_PROVIDER_PRESETS,
  AiNotConfiguredError,
  CUSTOM_ENDPOINT_TEMPLATES,
  detectApiKeyMismatch,
  isAiConfigured,
  resolveProviderId,
  type AiModelOption,
  type AiProviderPreset,
  type ApiKeyMismatchHint,
  type CustomEndpointTemplate,
} from './aiPresets';
export { selectBoundedNotesContext } from './aiContext';
export {
  compileNotesIntoOutline,
  compilePodcastScriptFromNotes,
} from './contentCompilers';
export {
  fetchProviderModels as fetchAvailableModels,
  testAiConnection,
} from './aiProviders';
export type {
  AgentPendingProposal,
  AgentToolContext,
  AgentToolExecutionLog,
} from './aiTools';
export type { ChatTurnMessage, ImageAttachmentPayload } from './aiProviders';

export async function askLaxAi(params: {
  prompt: string;
  notes: NoteRecord[];
  attachments?: AttachmentRecord[];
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
    attachments,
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
    attachments,
    index,
  });

  if (provider === 'gemini') {
    return callGeminiGenerateContent({
      provider,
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
      provider,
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
    provider,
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

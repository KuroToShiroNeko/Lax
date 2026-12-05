import type { AiProviderConfig, NoteRecord } from '../types/lax';

export class AiNotConfiguredError extends Error {
  constructor() {
    super(
      'No AI API endpoint configured. Add an OpenAI-compatible endpoint and API key in Settings.',
    );
    this.name = 'AiNotConfiguredError';
  }
}

export function isAiConfigured(
  config: AiProviderConfig | null | undefined,
): config is AiProviderConfig {
  return Boolean(config && config.endpoint.trim() && config.apiKey.trim());
}

export async function askLaxAi(params: {
  prompt: string;
  notes: NoteRecord[];
  config: AiProviderConfig | null | undefined;
}): Promise<string> {
  const { prompt, notes, config } = params;
  if (!isAiConfigured(config)) {
    throw new AiNotConfiguredError();
  }

  const trimmedEndpoint = config.endpoint.trim().replace(/\/+$/, '');
  const url = trimmedEndpoint.endsWith('/chat/completions')
    ? trimmedEndpoint
    : `${trimmedEndpoint}/chat/completions`;

  const noteContext = notes.length
    ? notes
        .map(
          (n, i) =>
            `[${i + 1}] ${n.title}${n.category ? ` (${n.category})` : ''}\n${n.content}`,
        )
        .join('\n\n---\n\n')
    : 'The user currently has no saved notes.';

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: config.model.trim() || 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content:
            'You are Lax AI, a concise personal notes assistant. Answer using the user notes context below when relevant.',
        },
        {
          role: 'user',
          content: `Notes Context:\n${noteContext}\n\nRequest:\n${prompt}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `AI request failed (${response.status}): ${errorText || response.statusText}`,
    );
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const reply = payload.choices?.[0]?.message?.content?.trim();
  if (!reply) {
    throw new Error('AI provider returned an empty response.');
  }
  return reply;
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
      const header = `## ${n.title}${n.category ? ` [${n.category}]` : ''}`;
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
    notes.length === 1 ? notes[0].title : `${notes[0].title} + ${notes.length - 1} more`;
  const segments = notes.map((note, idx) => {
    const body = note.content.trim() || 'No written content in this note.';
    return `Segment ${idx + 1}: ${note.title}.\n${body}`;
  });
  return {
    title,
    script: segments.join('\n\n'),
  };
}

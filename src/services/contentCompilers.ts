import type { NoteRecord } from '../types/lax';

export function stripMarkdownForSpeech(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/!\[\[att:[^|\]]+\|([^\]]+)\]\]/g, 'Attachment $1.')
    .replace(/\[\[([^[\]|]+?)(?:\|([^[\]]+?))?\]\]/g, (_, target, alias) =>
      String(alias || target).trim(),
    )
    .replace(/\[([^[\]\n]+)\]\(([^)\s]+)\)/g, '$1')
    .replace(/```[\s\S]*?```/g, 'Code snippet omitted.')
    .replace(/\$\$[\s\S]*?\$\$/g, 'Math formula.')
    .replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/^>\s*\[!(?:info|warning|tip)\]\s*/gim, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*$/gm, '')
    .replace(/\|/g, ', ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^(\s*)[-*+]\s+\[[xX]\]\s+/gm, 'Completed task: ')
    .replace(/^(\s*)[-*+]\s+\[\s\]\s+/gm, 'Open task: ')
    .replace(/^(\s*)[-*+]\s+/gm, '')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/\\\|/g, '|')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function splitSpeechChunks(text: string, maxChars = 220): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let buffer = '';

  for (const sentence of sentences) {
    if (!sentence) continue;
    if (sentence.length > maxChars) {
      if (buffer) {
        chunks.push(buffer.trim());
        buffer = '';
      }
      const words = sentence.split(/\s+/);
      let part = '';
      for (const word of words) {
        if ((part + ' ' + word).trim().length > maxChars && part) {
          chunks.push(part.trim());
          part = word;
        } else {
          part = part ? `${part} ${word}` : word;
        }
      }
      if (part) chunks.push(part.trim());
      continue;
    }
    if ((buffer + ' ' + sentence).trim().length > maxChars && buffer) {
      chunks.push(buffer.trim());
      buffer = sentence;
    } else {
      buffer = buffer ? `${buffer} ${sentence}` : sentence;
    }
  }
  if (buffer) chunks.push(buffer.trim());
  return chunks;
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
    const cleanBody =
      stripMarkdownForSpeech(note.content) || 'No written content in this note.';
    return `Segment ${idx + 1}: ${note.title}. ${cleanBody}`;
  });
  return {
    title,
    script: segments.join('\n\n'),
  };
}

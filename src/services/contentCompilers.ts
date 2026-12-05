import type { NoteRecord } from '../types/lax';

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

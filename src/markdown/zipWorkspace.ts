import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { LaxDatabase } from '../types/lax';
import { noteToMarkdown, parseMarkdownWithFrontmatter } from './frontmatter';
import { generateUlid } from '../utils/ulid';

function sanitizeFilename(input: string): string {
  return (
    input
      .trim()
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
      .replace(/\s+/g, ' ')
      .slice(0, 80) || 'untitled'
  );
}

function base64ToBytes(b64: string): Uint8Array {
  const pure = b64.includes(',') ? b64.split(',')[1] : b64;
  try {
    const bin = atob(pure);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    throw new Error('Corrupted base64 attachment payload.');
  }
}

function bytesToBase64(bytes: Uint8Array, mimeType: string): string {
  const CHUNK_SIZE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    parts.push(String.fromCharCode(...chunk));
  }
  return `data:${mimeType};base64,${btoa(parts.join(''))}`;
}

export function exportWorkspaceToZip(db: LaxDatabase): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const folderById = new Map(
    db.folders
      .filter((f) => !f.deletedAt)
      .map((f) => [f.id, sanitizeFilename(f.name)]),
  );

  const usedPaths = new Set<string>();
  const activeNotes = db.notes.filter((n) => !n.deletedAt);

  for (const note of activeNotes) {
    const folderSlug = note.folderId ? folderById.get(note.folderId) : null;
    const baseName = sanitizeFilename(note.title);
    let path = folderSlug
      ? `notes/${folderSlug}/${baseName}.md`
      : `notes/${baseName}.md`;
    if (usedPaths.has(path)) {
      path = folderSlug
        ? `notes/${folderSlug}/${baseName}-${note.id.slice(-6)}.md`
        : `notes/${baseName}-${note.id.slice(-6)}.md`;
    }
    usedPaths.add(path);
    const md = noteToMarkdown(note, folderSlug ?? null);
    files[path] = strToU8(md);
  }

  for (const att of db.attachments ?? []) {
    files[`assets/${att.id}-${sanitizeFilename(att.name)}`] = base64ToBytes(
      att.dataBase64,
    );
  }

  files['lax-manifest.json'] = strToU8(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        schemaVersion: db.meta.schemaVersion,
        noteCount: activeNotes.length,
        folderCount: folderById.size,
      },
      null,
      2,
    ),
  );

  return zipSync(files, { level: 6 });
}

export interface ImportedWorkspaceResult {
  folders: Array<{ name: string }>;
  notes: Array<{
    id?: string;
    title: string;
    content: string;
    category: string;
    folderName: string | null;
    pinned: boolean;
    dailyDate: string | null;
    properties: Record<string, string | boolean | string[]>;
    propertyTypes: Record<string, 'text' | 'select' | 'date' | 'url' | 'checkbox' | 'tags'>;
  }>;
  attachments: Array<{
    id: string;
    name: string;
    mimeType: string;
    size: number;
    dataBase64: string;
  }>;
}

export function importWorkspaceFromZip(zipBytes: Uint8Array): ImportedWorkspaceResult {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zipBytes);
  } catch {
    throw new Error('Invalid or corrupted ZIP archive.');
  }
  const folderNames = new Set<string>();
  const notes: ImportedWorkspaceResult['notes'] = [];
  const attachments: ImportedWorkspaceResult['attachments'] = [];

  for (const [rawPath, content] of Object.entries(entries)) {
    const path = rawPath.replace(/\\/g, '/');
    if (path.endsWith('/')) continue;

    if (path.toLowerCase().endsWith('.md')) {
      const text = strFromU8(content);
      const parts = path.split('/');
      const filename = parts[parts.length - 1];
      const parsed = parseMarkdownWithFrontmatter(text, filename);

      // Infer folder from notes/<folder>/<file>.md if frontmatter omitted it
      let folderName = parsed.folderName;
      if (!folderName && parts.length >= 3 && parts[0] === 'notes') {
        folderName = parts[1];
      }
      if (folderName) folderNames.add(folderName);

      notes.push({
        id: parsed.id,
        title: parsed.title,
        content: parsed.content,
        category: parsed.category,
        folderName,
        pinned: parsed.pinned,
        dailyDate: parsed.dailyDate,
        properties: parsed.properties,
        propertyTypes: parsed.propertyTypes,
      });
    } else if (path.startsWith('assets/')) {
      const fileName = path.slice('assets/'.length);
      const dashIdx = fileName.indexOf('-');
      const id = dashIdx > 0 ? fileName.slice(0, dashIdx) : generateUlid();
      const name = dashIdx > 0 ? fileName.slice(dashIdx + 1) : fileName;
      const ext = name.split('.').pop()?.toLowerCase() ?? '';
      const mimeType =
        ext === 'png'
          ? 'image/png'
          : ext === 'jpg' || ext === 'jpeg'
            ? 'image/jpeg'
            : ext === 'webp'
              ? 'image/webp'
              : ext === 'pdf'
                ? 'application/pdf'
                : 'application/octet-stream';
      attachments.push({
        id,
        name,
        mimeType,
        size: content.byteLength,
        dataBase64: bytesToBase64(content, mimeType),
      });
    }
  }

  return {
    folders: Array.from(folderNames).map((name) => ({ name })),
    notes,
    attachments,
  };
}

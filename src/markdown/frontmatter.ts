import type {
  NotePropertyType,
  NotePropertyValue,
  NoteRecord,
} from '../types/lax';

function escapeYamlString(value: string): string {
  if (/[:#\n\r"'{}[\],&*!|>%@`]|^\s|\s$/.test(value) || value === '') {
    return JSON.stringify(value);
  }
  return value;
}

function unquoteYaml(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    try {
      if (trimmed.startsWith('"')) {
        return JSON.parse(trimmed) as string;
      }
      return trimmed.slice(1, -1).replace(/''/g, "'");
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

export function noteToMarkdown(
  note: NoteRecord,
  folderName: string | null = null,
): string {
  const lines: string[] = ['---'];
  lines.push(`id: ${escapeYamlString(note.id)}`);
  lines.push(`title: ${escapeYamlString(note.title)}`);
  if (note.category) {
    lines.push(`category: ${escapeYamlString(note.category)}`);
  }
  if (folderName) {
    lines.push(`folder: ${escapeYamlString(folderName)}`);
  }
  lines.push(`pinned: ${note.pinned ? 'true' : 'false'}`);
  if (note.isDaily && note.dailyDate) {
    lines.push(`dailyDate: ${escapeYamlString(note.dailyDate)}`);
  }
  lines.push(`created: ${escapeYamlString(note.createdAt)}`);
  lines.push(`updated: ${escapeYamlString(note.updatedAt)}`);

  const props = note.properties ?? {};
  const propKeys = Object.keys(props);
  if (propKeys.length > 0) {
    lines.push('properties:');
    for (const key of propKeys) {
      const val = props[key];
      if (Array.isArray(val)) {
        lines.push(
          `  ${escapeYamlString(key)}: [${val.map((v) => escapeYamlString(v)).join(', ')}]`,
        );
      } else if (typeof val === 'boolean') {
        lines.push(`  ${escapeYamlString(key)}: ${val ? 'true' : 'false'}`);
      } else {
        lines.push(`  ${escapeYamlString(key)}: ${escapeYamlString(String(val))}`);
      }
    }
  }

  lines.push('---');
  lines.push('');
  lines.push(note.content);
  return lines.join('\n');
}

export interface ParsedMarkdownNote {
  id?: string;
  title: string;
  content: string;
  category: string;
  folderName: string | null;
  pinned: boolean;
  dailyDate: string | null;
  createdAt?: string;
  updatedAt?: string;
  properties: Record<string, NotePropertyValue>;
  propertyTypes: Record<string, NotePropertyType>;
}

export function parseMarkdownWithFrontmatter(
  rawText: string,
  fallbackFilename = 'Imported Note',
): ParsedMarkdownNote {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);

  const fallbackTitle = fallbackFilename.replace(/\.md$/i, '').trim() || 'Untitled Note';
  if (!match) {
    const headingMatch = normalized.match(/^#\s+(.+)\n?/);
    return {
      title: headingMatch ? headingMatch[1].trim() : fallbackTitle,
      content: normalized.trimStart(),
      category: '',
      folderName: null,
      pinned: false,
      dailyDate: null,
      properties: {},
      propertyTypes: {},
    };
  }

  const frontmatter = match[1];
  const body = match[2].replace(/^\n/, '');
  const result: ParsedMarkdownNote = {
    title: fallbackTitle,
    content: body,
    category: '',
    folderName: null,
    pinned: false,
    dailyDate: null,
    properties: {},
    propertyTypes: {},
  };

  let inProperties = false;
  for (const line of frontmatter.split('\n')) {
    if (!line.trim()) continue;
    if (line.trim() === 'properties:') {
      inProperties = true;
      continue;
    }

    if (inProperties && /^\s{2,}/.test(line)) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = unquoteYaml(line.slice(0, idx));
      const rawVal = line.slice(idx + 1).trim();
      if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
        const inner = rawVal.slice(1, -1).trim();
        const items = inner
          ? inner.split(',').map((s) => unquoteYaml(s)).filter(Boolean)
          : [];
        result.properties[key] = items;
        result.propertyTypes[key] = 'tags';
      } else if (rawVal === 'true' || rawVal === 'false') {
        result.properties[key] = rawVal === 'true';
        result.propertyTypes[key] = 'checkbox';
      } else {
        const str = unquoteYaml(rawVal);
        result.properties[key] = str;
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
          result.propertyTypes[key] = 'date';
        } else if (/^https?:\/\//i.test(str)) {
          result.propertyTypes[key] = 'url';
        } else {
          result.propertyTypes[key] = 'text';
        }
      }
      continue;
    }

    inProperties = false;
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim();
    const val = unquoteYaml(line.slice(colon + 1));

    switch (key) {
      case 'id':
        result.id = val;
        break;
      case 'title':
        result.title = val || fallbackTitle;
        break;
      case 'category':
        result.category = val;
        break;
      case 'folder':
        result.folderName = val || null;
        break;
      case 'pinned':
        result.pinned = val === 'true';
        break;
      case 'dailyDate':
        result.dailyDate = val || null;
        break;
      case 'created':
        result.createdAt = val;
        break;
      case 'updated':
        result.updatedAt = val;
        break;
    }
  }

  return result;
}

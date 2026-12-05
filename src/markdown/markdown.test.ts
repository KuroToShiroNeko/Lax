import { describe, expect, it } from 'vitest';
import { noteToMarkdown, parseMarkdownWithFrontmatter } from './frontmatter';
import {
  buildNestedTagTree,
  extractAllTasks,
  extractBacklinks,
  extractInlineTags,
  extractUnlinkedMentions,
  extractWikilinks,
  htmlToMarkdown,
  linkUnlinkedMentionInContent,
  toggleTaskLineInContent,
  updateTaskMetadataInContent,
} from './parsers';
import { exportWorkspaceToZip, importWorkspaceFromZip } from './zipWorkspace';
import { createEmptyDatabase } from '../db/schema';
import { parseMarkdownBlocks, serializeTableToMarkdown } from '../editor/blockParser';
import type { NoteRecord } from '../types/lax';

function makeNote(overrides: Partial<NoteRecord>): NoteRecord {
  return {
    id: overrides.id ?? 'note-1',
    title: overrides.title ?? 'Sample',
    content: overrides.content ?? '',
    category: overrides.category ?? '',
    folderId: overrides.folderId ?? null,
    pinned: overrides.pinned ?? false,
    createdAt: overrides.createdAt ?? '2026-12-05T00:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-12-05T00:00:00.000Z',
    properties: overrides.properties ?? {},
    propertyTypes: overrides.propertyTypes ?? {},
    ...overrides,
  };
}

describe('Markdown, Frontmatter, Links, Tags, Tasks, and ZIP', () => {
  it('round-trips YAML frontmatter and custom properties cleanly', () => {
    const note = makeNote({
      id: '01JEXYZ',
      title: 'Project Alpha',
      category: 'Work',
      pinned: true,
      properties: {
        Status: 'In Progress',
        Tags: ['alpha', 'q4'],
        Done: false,
      },
      content: '# Overview\n\nBody text.',
    });

    const md = noteToMarkdown(note, 'Engineering');
    const parsed = parseMarkdownWithFrontmatter(md);

    expect(parsed.id).toBe('01JEXYZ');
    expect(parsed.title).toBe('Project Alpha');
    expect(parsed.folderName).toBe('Engineering');
    expect(parsed.pinned).toBe(true);
    expect(parsed.properties.Status).toBe('In Progress');
    expect(parsed.properties.Tags).toEqual(['alpha', 'q4']);
    expect(parsed.properties.Done).toBe(false);
    expect(parsed.content).toContain('# Overview');
  });

  it('exports and imports workspace ZIP losslessly with attachments', () => {
    const db = createEmptyDatabase();
    db.folders.push({
      id: 'f1',
      name: 'Specs',
      createdAt: '2026-12-05T00:00:00.000Z',
      updatedAt: '2026-12-05T00:00:00.000Z',
    });
    db.notes.push(
      makeNote({
        id: 'n1',
        title: 'API Spec',
        folderId: 'f1',
        content: 'Details with #eng/api and [[Roadmap]].',
      }),
    );

    const zipBytes = exportWorkspaceToZip(db);
    const imported = importWorkspaceFromZip(zipBytes);

    expect(imported.folders.map((f) => f.name)).toContain('Specs');
    expect(imported.notes).toHaveLength(1);
    expect(imported.notes[0].title).toBe('API Spec');
    expect(imported.notes[0].folderName).toBe('Specs');
    expect(imported.notes[0].content).toContain('#eng/api');
  });

  it('extracts nested tags, wikilinks, backlinks, and unlinked mentions', () => {
    const target = makeNote({ id: 'n-target', title: 'Architecture' });
    const linker = makeNote({
      id: 'n-linker',
      title: 'Sprint Plan',
      content:
        'Review [[Architecture|Arch Doc]] #work/backend/infra.\nAlso check #work/frontend.',
    });
    const unlinked = makeNote({
      id: 'n-unlinked',
      title: 'Meeting Notes',
      content: 'We discussed Architecture changes today.',
    });

    expect(extractInlineTags(linker.content)).toEqual([
      'work/backend/infra',
      'work/frontend',
    ]);
    const tree = buildNestedTagTree([linker]);
    expect(tree[0].segment).toBe('work');
    expect(tree[0].children.map((c) => c.segment)).toEqual([
      'backend',
      'frontend',
    ]);

    expect(extractWikilinks(linker.content)[0].target).toBe('Architecture');
    expect(extractBacklinks(target, [target, linker, unlinked])).toHaveLength(1);
    expect(
      extractUnlinkedMentions(target, [target, linker, unlinked]),
    ).toHaveLength(1);

    const linkedText = linkUnlinkedMentionInContent(
      unlinked.content,
      'Architecture',
    );
    expect(linkedText).toBe('We discussed [[Architecture]] changes today.');
  });

  it('extracts tasks and supports bi-directional toggle and metadata updates', () => {
    const note = makeNote({
      id: 'n-tasks',
      title: 'Todo',
      content: '- [ ] Ship release @due(2026-12-10) !high #ops\n- [x] Setup CI',
    });

    const tasks = extractAllTasks([note]);
    expect(tasks).toHaveLength(2);
    expect(tasks[0].dueDate).toBe('2026-12-10');
    expect(tasks[0].priority).toBe('high');
    expect(tasks[1].checked).toBe(true);

    const toggled = toggleTaskLineInContent(note.content, 0, true, '2026-12-05');
    expect(toggled).toContain('- [x] Ship release @due(2026-12-10) !high #ops @done(2026-12-05)');

    const updatedMeta = updateTaskMetadataInContent(note.content, 0, {
      dueDate: '2026-12-20',
      priority: 'med',
    });
    expect(updatedMeta).toContain('@due(2026-12-20)');
    expect(updatedMeta).toContain('!med');
  });

  it('parses hybrid blocks and converts messy HTML to clean Markdown', () => {
    const md = [
      '# Title',
      '> [!info] Heads up',
      '> Important detail',
      '| A | B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '```ts',
      'const x = 1;',
      '```',
      '$$E = mc^2$$',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'callout',
      'table',
      'code',
      'math',
    ]);

    expect(serializeTableToMarkdown(['A', 'B'], [['1', '2']])).toContain(
      '| A | B |',
    );

    const cleanMd = htmlToMarkdown(
      '<h2 style="color:red">Hello</h2><p><strong>Bold</strong> and <a href="https://example.com">link</a></p>',
    );
    expect(cleanMd).toContain('## Hello');
    expect(cleanMd).toContain('**Bold**');
    expect(cleanMd).toContain('[link](https://example.com)');
  });
});

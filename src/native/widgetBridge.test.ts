import { describe, expect, it } from 'vitest';
import { createLaxDb } from '../db/laxDb';
import { extractAllTasks } from '../markdown/parsers';
import {
  buildWidgetSnapshot,
  stripMarkdownForWidget,
} from './widgetBridge';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('widgetBridge', () => {
  it('strips Markdown syntax cleanly for Scratchpad widget preview', () => {
    const raw =
      '# Sprint Notes\n\n- [ ] Ship **Nothing** widgets\n- [x] Setup [[Architecture|Arch Doc]]\n- Plain item';
    const stripped = stripMarkdownForWidget(raw);

    expect(stripped).toContain('Sprint Notes');
    expect(stripped).toContain('☐ Ship Nothing widgets');
    expect(stripped).toContain('☑ Setup Arch Doc');
    expect(stripped).toContain('• Plain item');
    expect(stripped).not.toContain('# ');
    expect(stripped).not.toContain('**');
    expect(stripped).not.toContain('[[');
  });

  it('never leaks notes or tasks in widget snapshot when vaultLocked is true', () => {
    const db = createLaxDb(createMemoryStorage());
    const note = db.notesRepo.create({
      title: 'Private Keys',
      content: '- [ ] Secret task item',
      pinned: true,
    });
    const tasks = extractAllTasks([note]);

    const lockedSnap = buildWidgetSnapshot({
      notes: [note],
      tasks,
      vaultLocked: true,
      todayIso: '2026-12-05',
    });
    expect(lockedSnap.vaultLocked).toBe(true);
    expect(lockedSnap.notes).toEqual([]);
    expect(lockedSnap.tasks).toEqual([]);

    const openSnap = buildWidgetSnapshot({
      notes: [note],
      tasks,
      vaultLocked: false,
      todayIso: '2026-12-05',
    });
    expect(openSnap.notes).toHaveLength(1);
    expect(openSnap.notes[0].title).toBe('Private Keys');
    expect(openSnap.tasks).toHaveLength(1);
    expect(openSnap.tasks[0].text).toBe('Secret task item');
  });

  it('reconciles widget checkbox toggle back onto Markdown source note cleanly', () => {
    const db = createLaxDb(createMemoryStorage());
    const note = db.notesRepo.create({
      title: 'Daily 2026-12-05',
      content: '- [ ] First item\n- [ ] Second item',
    });

    db.notesRepo.toggleTaskAtLine(note.id, 1, true);
    const reloaded = db.notesRepo.getById(note.id);
    expect(reloaded?.content).toMatch(
      /^- \[ \] First item\n- \[x\] Second item @done\(\d{4}-\d{2}-\d{2}\)$/,
    );
  });
});

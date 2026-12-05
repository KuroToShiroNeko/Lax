import { searchNotes } from '../search/searchEngine';
import type { VaultSearchIndex } from '../search/vaultIndex';
import type { FolderRecord, NoteRecord } from '../types/lax';
import { getLocalIsoDate } from '../utils/time';
import { generateUlid } from '../utils/ulid';

export interface LaxToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<
      string,
      {
        type: 'string' | 'boolean';
        description: string;
      }
    >;
    required: string[];
  };
}

export const LAX_AGENT_TOOLS: LaxToolDefinition[] = [
  {
    name: 'search_notes',
    description:
      'Search the user notes vault by keyword, tag:#name, in:folder, is:task, or updated:7d.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query or operator expression.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_note',
    description:
      'Read the full Markdown content of a specific note by its exact title or ID.',
    parameters: {
      type: 'object',
      properties: {
        titleOrId: {
          type: 'string',
          description: 'Exact note title or note ID.',
        },
      },
      required: ['titleOrId'],
    },
  },
  {
    name: 'list_folders',
    description: 'List all active folders in the user vault.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'create_note',
    description: 'Create and save a new Markdown note in the user vault.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Title for the new note.' },
        content: { type: 'string', description: 'Markdown body content.' },
        category: {
          type: 'string',
          description: 'Optional tag or category name.',
        },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'update_note',
    description:
      'Replace or append Markdown content on an existing note identified by title or ID.',
    parameters: {
      type: 'object',
      properties: {
        titleOrId: {
          type: 'string',
          description: 'Title or ID of the existing note to update.',
        },
        content: {
          type: 'string',
          description: 'Markdown content to set or append.',
        },
        append: {
          type: 'boolean',
          description: 'If true, append to existing content instead of replacing.',
        },
      },
      required: ['titleOrId', 'content'],
    },
  },
  {
    name: 'tag_note',
    description: 'Set or update the category tag of an existing note.',
    parameters: {
      type: 'object',
      properties: {
        titleOrId: { type: 'string', description: 'Title or ID of the note.' },
        tag: { type: 'string', description: 'Tag/category label to set.' },
      },
      required: ['titleOrId', 'tag'],
    },
  },
  {
    name: 'delete_note',
    description: 'Move an existing note to trash (soft delete) by title or ID.',
    parameters: {
      type: 'object',
      properties: {
        titleOrId: { type: 'string', description: 'Title or ID of the note to delete.' },
      },
      required: ['titleOrId'],
    },
  },
  {
    name: 'create_task',
    description: "Add a checklist task (- [ ] ...) to today's Daily Note.",
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Task description text.' },
        dueDate: {
          type: 'string',
          description: 'Optional YYYY-MM-DD due date.',
        },
        priority: {
          type: 'string',
          description: 'Optional priority: high, med, or low.',
        },
      },
      required: ['text'],
    },
  },
  {
    name: 'toggle_task',
    description: 'Mark a task completed or open by matching text in a note.',
    parameters: {
      type: 'object',
      properties: {
        taskText: {
          type: 'string',
          description: 'Substring or full text of the checklist task.',
        },
        completed: {
          type: 'boolean',
          description: 'True to mark completed, false to mark open.',
        },
        noteTitleOrId: {
          type: 'string',
          description:
            'Optional note title or ID to target when similarly named tasks exist across multiple notes.',
        },
      },
      required: ['taskText', 'completed'],
    },
  },
];

export interface AgentPendingProposal {
  id: string;
  tool: 'update_note' | 'delete_note';
  summary: string;
  noteId: string;
  noteTitle: string;
  nextContent?: string;
}

export interface AgentToolContext {
  notes: NoteRecord[];
  folders?: FolderRecord[];
  index?: VaultSearchIndex;
  requireDestructiveConfirm?: boolean;
  onPendingProposal?: (proposal: AgentPendingProposal) => void;
  createNote?: (input: {
    title: string;
    content: string;
    category?: string;
  }) => NoteRecord;
  updateNote?: (
    id: string,
    patch: { content?: string; title?: string; category?: string },
  ) => NoteRecord;
  deleteNote?: (id: string) => void;
  getOrCreateDailyNote?: (dateStr?: string) => NoteRecord;
  toggleTaskAtLine?: (
    noteId: string,
    lineIndex: number,
    checked: boolean,
  ) => NoteRecord;
}

export interface AgentToolExecutionLog {
  tool: string;
  summary: string;
}

function findNoteByRef(notes: NoteRecord[], rawRef: unknown): NoteRecord | undefined {
  const ref = String(rawRef ?? '').trim().toLowerCase();
  if (!ref) return undefined;
  return notes.find(
    (n) => n.id.toLowerCase() === ref || n.title.trim().toLowerCase() === ref,
  );
}

export function executeAgentToolCall(
  name: string,
  args: Record<string, unknown>,
  ctx: AgentToolContext,
  actionsLog: AgentToolExecutionLog[],
): Record<string, unknown> {
  if (name === 'search_notes') {
    const query = String(args.query ?? '').trim();
    const hits = searchNotes({
      notes: ctx.notes,
      folders: ctx.folders ?? [],
      rawQuery: query,
      index: ctx.index,
    }).slice(0, 8);
    actionsLog.push({
      tool: 'search_notes',
      summary: `Searched "${query}" (${hits.length} hit(s))`,
    });
    return {
      matches: hits.map((h) => ({
        id: h.note.id,
        title: h.note.title,
        snippet: h.snippet,
        updatedAt: h.note.updatedAt,
      })),
    };
  }

  if (name === 'read_note') {
    const found = findNoteByRef(ctx.notes, args.titleOrId);
    if (!found) {
      return { error: `Note "${args.titleOrId ?? ''}" not found.` };
    }
    actionsLog.push({ tool: 'read_note', summary: `Read [[${found.title}]]` });
    return {
      id: found.id,
      title: found.title,
      category: found.category,
      content: found.content.slice(0, 12_000),
    };
  }

  if (name === 'list_folders') {
    const folders = ctx.folders ?? [];
    actionsLog.push({
      tool: 'list_folders',
      summary: `Listed ${folders.length} folder(s)`,
    });
    return {
      folders: folders.map((f) => ({ id: f.id, name: f.name })),
    };
  }

  if (name === 'create_note') {
    if (!ctx.createNote) {
      return { error: 'Note creation is unavailable in this read-only context.' };
    }
    const title = String(args.title ?? '').trim() || 'AI Draft Note';
    const content = String(args.content ?? '').trim() || `# ${title}`;
    const category =
      typeof args.category === 'string' ? args.category.trim() : '';
    const created = ctx.createNote({ title, content, category });
    ctx.notes = [created, ...ctx.notes];
    actionsLog.push({
      tool: 'create_note',
      summary: `Created note [[${created.title}]]`,
    });
    return { ok: true, id: created.id, title: created.title };
  }

  if (name === 'update_note') {
    if (!ctx.updateNote) {
      return { error: 'Note editing is unavailable in this context.' };
    }
    const target = findNoteByRef(ctx.notes, args.titleOrId);
    if (!target) {
      return { error: `Note "${args.titleOrId ?? ''}" not found.` };
    }
    const incoming = String(args.content ?? '');
    const isAppend = args.append === true;
    const nextContent = isAppend
      ? target.content.trimEnd()
        ? `${target.content.trimEnd()}\n\n${incoming}`
        : incoming
      : incoming;

    if (!isAppend && ctx.requireDestructiveConfirm && ctx.onPendingProposal) {
      const proposal: AgentPendingProposal = {
        id: generateUlid(),
        tool: 'update_note',
        summary: `Replace content of [[${target.title}]]`,
        noteId: target.id,
        noteTitle: target.title,
        nextContent,
      };
      ctx.onPendingProposal(proposal);
      actionsLog.push({
        tool: 'update_note',
        summary: `Awaiting confirmation to overwrite [[${target.title}]]`,
      });
      return {
        pendingConfirmation: true,
        message: `Queued destructive overwrite of "${target.title}" for user confirmation in UI.`,
      };
    }

    const updated = ctx.updateNote(target.id, { content: nextContent });
    ctx.notes = ctx.notes.map((n) => (n.id === updated.id ? updated : n));
    actionsLog.push({
      tool: 'update_note',
      summary: `Updated [[${updated.title}]]`,
    });
    return { ok: true, id: updated.id, title: updated.title };
  }

  if (name === 'tag_note') {
    if (!ctx.updateNote) {
      return { error: 'Note tagging is unavailable in this context.' };
    }
    const target = findNoteByRef(ctx.notes, args.titleOrId);
    if (!target) {
      return { error: `Note "${args.titleOrId ?? ''}" not found.` };
    }
    const tag = String(args.tag ?? '').trim().replace(/^#/, '');
    if (!tag) return { error: 'Tag cannot be empty.' };
    const updated = ctx.updateNote(target.id, { category: tag });
    ctx.notes = ctx.notes.map((n) => (n.id === updated.id ? updated : n));
    actionsLog.push({
      tool: 'tag_note',
      summary: `Tagged [[${updated.title}]] as #${tag}`,
    });
    return { ok: true, id: updated.id, title: updated.title, category: tag };
  }

  if (name === 'delete_note') {
    if (!ctx.deleteNote) {
      return { error: 'Note deletion is unavailable in this context.' };
    }
    const target = findNoteByRef(ctx.notes, args.titleOrId);
    if (!target) {
      return { error: `Note "${args.titleOrId ?? ''}" not found.` };
    }
    if (ctx.requireDestructiveConfirm && ctx.onPendingProposal) {
      ctx.onPendingProposal({
        id: generateUlid(),
        tool: 'delete_note',
        summary: `Delete [[${target.title}]]`,
        noteId: target.id,
        noteTitle: target.title,
      });
      actionsLog.push({
        tool: 'delete_note',
        summary: `Awaiting confirmation to delete [[${target.title}]]`,
      });
      return {
        pendingConfirmation: true,
        message: `Queued deletion of "${target.title}" for user confirmation in UI.`,
      };
    }
    ctx.deleteNote(target.id);
    ctx.notes = ctx.notes.filter((n) => n.id !== target.id);
    actionsLog.push({
      tool: 'delete_note',
      summary: `Deleted [[${target.title}]]`,
    });
    return { ok: true, deletedId: target.id, title: target.title };
  }

  if (name === 'create_task') {
    if (!ctx.getOrCreateDailyNote || !ctx.updateNote) {
      return { error: 'Task creation is unavailable in this context.' };
    }
    const text = String(args.text ?? '').trim();
    if (!text) return { error: 'Task text cannot be empty.' };
    const due =
      typeof args.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dueDate)
        ? ` @due(${args.dueDate})`
        : '';
    const prio =
      args.priority === 'high' || args.priority === 'med' || args.priority === 'low'
        ? ` !${args.priority}`
        : '';
    const daily = ctx.getOrCreateDailyNote(getLocalIsoDate());
    const line = `- [ ] ${text}${due}${prio}`;
    const nextContent = daily.content.trimEnd()
      ? `${daily.content.trimEnd()}\n${line}`
      : line;
    const updated = ctx.updateNote(daily.id, { content: nextContent });
    ctx.notes = ctx.notes.map((n) => (n.id === updated.id ? updated : n));
    actionsLog.push({
      tool: 'create_task',
      summary: `Added task "${text}" to [[${daily.title}]]`,
    });
    return { ok: true, noteTitle: daily.title, line };
  }

  if (name === 'toggle_task') {
    if (!ctx.toggleTaskAtLine) {
      return { error: 'Task toggling is unavailable in this context.' };
    }
    const needle = String(args.taskText ?? '').trim().toLowerCase();
    const completed = Boolean(args.completed);
    if (!needle) return { error: 'taskText is required.' };

    const rawNoteRef = String(args.noteTitleOrId ?? '').trim();
    let candidateNotes = ctx.notes;
    if (rawNoteRef) {
      const targetNote = findNoteByRef(ctx.notes, rawNoteRef);
      if (!targetNote) {
        return { error: `Note "${rawNoteRef}" not found.` };
      }
      candidateNotes = [targetNote];
    }

    for (const note of candidateNotes) {
      const lines = note.content.split('\n');
      for (let idx = 0; idx < lines.length; idx += 1) {
        if (
          /^\s*[-*+]\s+\[[ xX]\]\s+/.test(lines[idx]) &&
          lines[idx].toLowerCase().includes(needle)
        ) {
          const updated = ctx.toggleTaskAtLine(note.id, idx, completed);
          ctx.notes = ctx.notes.map((n) => (n.id === updated.id ? updated : n));
          actionsLog.push({
            tool: 'toggle_task',
            summary: `${completed ? 'Completed' : 'Reopened'} task in [[${note.title}]]`,
          });
          return { ok: true, noteTitle: note.title, lineIndex: idx, completed };
        }
      }
    }
    return {
      error: `No checklist task matching "${args.taskText ?? ''}" was found.`,
    };
  }

  return { error: `Unknown tool "${name}".` };
}

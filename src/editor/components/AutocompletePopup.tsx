import {
  AlertTriangle,
  CheckSquare,
  Code2,
  FileText,
  Heading1,
  Heading2,
  Info,
  Lightbulb,
  List,
  Plus,
  Sigma,
  Table2,
} from 'lucide-react';
import type { NoteRecord } from '../../types/lax';
import { getLocalIsoDate } from '../../utils/time';

export interface SlashCommandItem {
  id: string;
  label: string;
  hint: string;
  insertText: string;
  icon: typeof Heading1;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'h1',
    label: 'Heading 1',
    hint: '# Large section title',
    insertText: '# ',
    icon: Heading1,
  },
  {
    id: 'h2',
    label: 'Heading 2',
    hint: '## Subsection title',
    insertText: '## ',
    icon: Heading2,
  },
  {
    id: 'task',
    label: 'Checklist Task',
    hint: '- [ ] Actionable item',
    insertText: '- [ ] ',
    icon: CheckSquare,
  },
  {
    id: 'list',
    label: 'Bullet List',
    hint: '- List item',
    insertText: '- ',
    icon: List,
  },
  {
    id: 'callout-info',
    label: 'Callout: Info',
    hint: '> [!info] Note block',
    insertText: '> [!info] Info\n> ',
    icon: Info,
  },
  {
    id: 'callout-warning',
    label: 'Callout: Warning',
    hint: '> [!warning] Alert block',
    insertText: '> [!warning] Warning\n> ',
    icon: AlertTriangle,
  },
  {
    id: 'callout-tip',
    label: 'Callout: Tip',
    hint: '> [!tip] Pro tip block',
    insertText: '> [!tip] Tip\n> ',
    icon: Lightbulb,
  },
  {
    id: 'code',
    label: 'Code Block',
    hint: '```typescript',
    insertText: '```typescript\n\n```',
    icon: Code2,
  },
  {
    id: 'table',
    label: 'Table',
    hint: 'Editable 2x2 table',
    insertText: '| Column 1 | Column 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |',
    icon: Table2,
  },
  {
    id: 'math',
    label: 'Math Block (LaTeX)',
    hint: '$$E = mc^2$$',
    insertText: '$$\nE = mc^2\n$$',
    icon: Sigma,
  },
  {
    id: 'date',
    label: "Today's Date",
    hint: 'YYYY-MM-DD',
    insertText: getLocalIsoDate(),
    icon: FileText,
  },
];

interface AutocompletePopupProps {
  slashCommands: SlashCommandItem[];
  slashIndex: number;
  onSelectSlash: (cmd: SlashCommandItem) => void;
  wikiQuery: string | null;
  wikiNotes: NoteRecord[];
  onSelectWikilink: (title: string, createIfMissing?: boolean) => void;
  tags: string[];
  onSelectTag: (tag: string) => void;
}

export function AutocompletePopup({
  slashCommands,
  slashIndex,
  onSelectSlash,
  wikiQuery,
  wikiNotes,
  onSelectWikilink,
  tags,
  onSelectTag,
}: AutocompletePopupProps) {
  if (slashCommands.length > 0) {
    return (
      <div
        role="listbox"
        aria-label="Slash commands"
        className="absolute left-0 right-0 bottom-20 z-30 glass-folder bg-zinc-950/95 rounded-2xl border border-white/15 p-1.5 max-h-56 overflow-y-auto shadow-2xl"
      >
        {slashCommands.map((cmd, idx) => {
          const Icon = cmd.icon;
          return (
            <button
              key={cmd.id}
              type="button"
              onClick={() => onSelectSlash(cmd)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-xs ${
                idx === slashIndex
                  ? 'bg-white/15 text-white'
                  : 'text-zinc-300 hover:bg-white/10'
              }`}
            >
              <Icon className="w-4 h-4 text-[#FF8C69] shrink-0" />
              <div className="min-w-0">
                <div className="font-medium truncate">{cmd.label}</div>
                <div className="text-[10px] text-zinc-500 truncate">
                  {cmd.hint}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  if (wikiQuery !== null) {
    return (
      <div
        role="listbox"
        aria-label="Wikilink suggestions"
        className="absolute left-0 right-0 bottom-20 z-30 glass-folder bg-zinc-950/95 rounded-2xl border border-white/15 p-1.5 max-h-52 overflow-y-auto shadow-2xl"
      >
        {wikiNotes.map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => onSelectWikilink(n.title)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs text-zinc-200 hover:bg-white/10"
          >
            <span className="truncate font-medium">{n.title}</span>
            <span className="text-[10px] text-zinc-500">Link note</span>
          </button>
        ))}
        {wikiQuery.trim() &&
          !wikiNotes.some(
            (n) => n.title.toLowerCase() === wikiQuery.trim().toLowerCase(),
          ) && (
            <button
              type="button"
              onClick={() => onSelectWikilink(wikiQuery.trim(), true)}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs text-[#A78BFA] hover:bg-white/10"
            >
              <Plus className="w-3.5 h-3.5" />
              Create &ldquo;{wikiQuery.trim()}&rdquo;
            </button>
          )}
      </div>
    );
  }

  if (tags.length > 0) {
    return (
      <div
        role="listbox"
        aria-label="Tag suggestions"
        className="absolute left-0 right-0 bottom-20 z-30 glass-folder bg-zinc-950/95 rounded-2xl border border-white/15 p-1.5 max-h-44 overflow-y-auto shadow-2xl"
      >
        {tags.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => onSelectTag(tag)}
            className="w-full px-3 py-2 rounded-xl text-left text-xs text-[#FF8C69] hover:bg-white/10"
          >
            #{tag}
          </button>
        ))}
      </div>
    );
  }

  return null;
}

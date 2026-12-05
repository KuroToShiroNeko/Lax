import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { ParsedTaskItem } from '../markdown/parsers';
import type { NoteRecord } from '../types/lax';
import { formatShortDate, getLocalIsoDate } from '../utils/time';

export interface WidgetLaunchAction {
  route: 'quick_capture' | 'note' | 'tasks' | 'daily';
  captureMode?: 'note' | 'voice' | 'task';
  noteId?: string;
}

export interface PendingWidgetToggle {
  noteId: string;
  lineIndex: number;
  taskText?: string;
  checked: boolean;
  toggledAt?: number;
}

export interface WidgetSnapshotNote {
  id: string;
  title: string;
  preview: string;
  updatedLabel: string;
  pinned: boolean;
  isDaily: boolean;
}

export interface WidgetSnapshotTask {
  noteId: string;
  noteTitle: string;
  lineIndex: number;
  text: string;
  checked: boolean;
  dueDate: string;
  priority: string;
}

export interface WidgetSnapshotPayload {
  vaultLocked: boolean;
  todayIso: string;
  notes: WidgetSnapshotNote[];
  tasks: WidgetSnapshotTask[];
}

interface LaxWidgetNativePlugin {
  syncSnapshot(options: { snapshot: WidgetSnapshotPayload }): Promise<void>;
  consumePendingToggles(): Promise<{ toggles?: PendingWidgetToggle[] }>;
  consumeLaunchAction(): Promise<{ action?: WidgetLaunchAction | null }>;
  addListener(
    eventName: 'widgetLaunchAction',
    listenerFunc: (event: { action?: WidgetLaunchAction }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'widgetTaskToggled',
    listenerFunc: () => void,
  ): Promise<PluginListenerHandle>;
}

const LaxWidgetNative =
  registerPlugin<LaxWidgetNativePlugin>('LaxWidget');

export function stripMarkdownForWidget(raw: string, maxChars = 600): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(/!\[\[att:[^|\]]+\|([^\]]+)\]\]/g, '[Attachment: $1]')
    .replace(/\[\[([^[\]|]+?)(?:\|([^[\]]+?))?\]\]/g, (_, target, alias) =>
      String(alias || target).trim(),
    )
    .replace(/\[([^[\]\n]+)\]\(([^)\s]+)\)/g, '$1')
    .replace(/```[\s\S]*?```/g, '[Code block]')
    .replace(/\$\$[\s\S]*?\$\$/g, '[Math]')
    .replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/^>\s*\[!(?:info|warning|tip)\]\s*/gim, '')
    .replace(/^>\s?/gm, '')
    .replace(/\\\|/g, '\u0000LAX_PIPE\u0000')
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*$/gm, '')
    .replace(/\|/g, ' · ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^(\s*)[-*+]\s+\[[xX]\]\s+/gm, '$1☑ ')
    .replace(/^(\s*)[-*+]\s+\[\s\]\s+/gm, '$1☐ ')
    .replace(/^(\s*)[-*+]\s+/gm, '$1• ')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/\u0000LAX_PIPE\u0000/g, '|')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

export function buildWidgetSnapshot(params: {
  notes: NoteRecord[];
  tasks: ParsedTaskItem[];
  vaultLocked: boolean;
  todayIso?: string;
}): WidgetSnapshotPayload {
  const todayIso = params.todayIso ?? getLocalIsoDate();
  if (params.vaultLocked) {
    return {
      vaultLocked: true,
      todayIso,
      notes: [],
      tasks: [],
    };
  }

  const notes: WidgetSnapshotNote[] = params.notes.slice(0, 40).map((note) => ({
    id: note.id,
    title: note.title || 'Untitled',
    preview: stripMarkdownForWidget(note.content),
    updatedLabel: formatShortDate(note.updatedAt),
    pinned: Boolean(note.pinned),
    isDaily: Boolean(note.isDaily),
  }));

  // Prioritize open tasks before completed ones so completed history never crowds out active tasks
  const prioritizedTasks = [
    ...params.tasks.filter((t) => !t.checked),
    ...params.tasks.filter((t) => t.checked),
  ].slice(0, 50);

  const tasks: WidgetSnapshotTask[] = prioritizedTasks.map((task) => ({
    noteId: task.noteId,
    noteTitle: task.noteTitle,
    lineIndex: task.lineIndex,
    text: task.text,
    checked: task.checked,
    dueDate: task.dueDate ?? '',
    priority: task.priority ?? 'none',
  }));

  return {
    vaultLocked: false,
    todayIso,
    notes,
    tasks,
  };
}

export async function syncWidgetSnapshot(
  snapshot: WidgetSnapshotPayload,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LaxWidgetNative.syncSnapshot({ snapshot });
  } catch {
    // Ignore when native widget bridge is unavailable (e.g., web build)
  }
}

export async function consumePendingWidgetToggles(): Promise<
  PendingWidgetToggle[]
> {
  if (!Capacitor.isNativePlatform()) return [];
  try {
    const res = await LaxWidgetNative.consumePendingToggles();
    return Array.isArray(res?.toggles) ? res.toggles : [];
  } catch {
    return [];
  }
}

export async function consumeWidgetLaunchAction(): Promise<WidgetLaunchAction | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const res = await LaxWidgetNative.consumeLaunchAction();
    return res?.action ?? null;
  } catch {
    return null;
  }
}

export function subscribeWidgetEvents(handlers: {
  onLaunchAction?: (action: WidgetLaunchAction) => void;
  onTaskToggled?: () => void;
}): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  const handles: PluginListenerHandle[] = [];
  let cancelled = false;

  if (handlers.onLaunchAction) {
    void LaxWidgetNative.addListener('widgetLaunchAction', (evt) => {
      if (evt?.action) handlers.onLaunchAction?.(evt.action);
    }).then((h) => {
      if (cancelled) void h.remove();
      else handles.push(h);
    });
  }

  if (handlers.onTaskToggled) {
    void LaxWidgetNative.addListener('widgetTaskToggled', () => {
      handlers.onTaskToggled?.();
    }).then((h) => {
      if (cancelled) void h.remove();
      else handles.push(h);
    });
  }

  return () => {
    cancelled = true;
    for (const h of handles) {
      void h.remove();
    }
  };
}

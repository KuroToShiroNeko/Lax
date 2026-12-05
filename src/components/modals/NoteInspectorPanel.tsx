import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type {
  BacklinkMatch,
  UnlinkedMentionMatch,
} from '../../markdown/parsers';
import type {
  NotePropertyType,
  NotePropertyValue,
  NoteRevisionRecord,
} from '../../types/lax';
import { formatDateTime } from '../../utils/time';

export type InspectorTab = 'none' | 'properties' | 'links' | 'history' | 'ai';

interface NoteInspectorPanelProps {
  inspector: InspectorTab;
  properties: Record<string, NotePropertyValue>;
  propertyTypes: Record<string, NotePropertyType>;
  onChangeProperties: (
    next: Record<string, NotePropertyValue>,
    nextTypes?: Record<string, NotePropertyType>,
  ) => void;
  backlinks: BacklinkMatch[];
  unlinkedMentions: UnlinkedMentionMatch[];
  onOpenNoteByTitle?: (title: string) => void;
  onLinkMention: (mention: UnlinkedMentionMatch) => void;
  revisions: NoteRevisionRecord[];
  onRestoreRevision: (revisionId: string) => void;
  aiBusy: boolean;
  aiStatus: string | null;
  onRunContextualAi: (action: 'summarize' | 'tasks' | 'links') => void;
  onOpenSettings?: () => void;
}

export function NoteInspectorPanel({
  inspector,
  properties,
  propertyTypes,
  onChangeProperties,
  backlinks,
  unlinkedMentions,
  onOpenNoteByTitle,
  onLinkMention,
  revisions,
  onRestoreRevision,
  aiBusy,
  aiStatus,
  onRunContextualAi,
  onOpenSettings,
}: NoteInspectorPanelProps) {
  const [newPropName, setNewPropName] = useState('');
  const [newPropType, setNewPropType] = useState<NotePropertyType>('text');

  if (inspector === 'none') return null;

  const handleAddProperty = () => {
    const key = newPropName.trim();
    if (!key) return;
    const defaultVal: NotePropertyValue =
      newPropType === 'checkbox'
        ? false
        : newPropType === 'tags'
          ? []
          : newPropType === 'date'
            ? new Date().toISOString().slice(0, 10)
            : '';
    onChangeProperties(
      { ...properties, [key]: defaultVal },
      { ...propertyTypes, [key]: newPropType },
    );
    setNewPropName('');
  };

  return (
    <div className="shrink-0 glass-folder rounded-2xl p-3.5 mb-3 max-h-52 overflow-y-auto hide-scrollbar space-y-2.5 text-xs">
      {inspector === 'properties' && (
        <>
          {Object.entries(properties).map(([key, val]) => {
            const pType = propertyTypes[key] ?? 'text';
            return (
              <div
                key={key}
                className="flex items-center gap-2 justify-between"
              >
                <span className="text-zinc-400 w-24 truncate">{key}</span>
                {pType === 'checkbox' ? (
                  <input
                    type="checkbox"
                    checked={Boolean(val)}
                    onChange={(e) =>
                      onChangeProperties({
                        ...properties,
                        [key]: e.target.checked,
                      })
                    }
                  />
                ) : (
                  <input
                    type={pType === 'date' ? 'date' : 'text'}
                    value={Array.isArray(val) ? val.join(', ') : String(val)}
                    onChange={(e) =>
                      onChangeProperties({
                        ...properties,
                        [key]:
                          pType === 'tags'
                            ? e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean)
                            : e.target.value,
                      })
                    }
                    className="flex-1 glass-pill rounded-xl px-2.5 py-1 text-xs text-white bg-zinc-950"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    const copy = { ...properties };
                    delete copy[key];
                    onChangeProperties(copy);
                  }}
                  aria-label={`Remove property ${key}`}
                  className="text-zinc-500 hover:text-red-300"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}

          <div className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              value={newPropName}
              onChange={(e) => setNewPropName(e.target.value)}
              placeholder="Property name (e.g. Status)"
              className="flex-1 glass-pill rounded-xl px-2.5 py-1.5 text-xs text-white"
            />
            <select
              value={newPropType}
              onChange={(e) =>
                setNewPropType(e.target.value as NotePropertyType)
              }
              className="glass-pill rounded-xl px-2 py-1.5 text-xs text-zinc-200 bg-zinc-950"
            >
              <option value="text">Text</option>
              <option value="select">Status</option>
              <option value="date">Date</option>
              <option value="url">URL</option>
              <option value="tags">Tags</option>
              <option value="checkbox">Checkbox</option>
            </select>
            <button
              type="button"
              onClick={handleAddProperty}
              aria-label="Add property"
              className="w-7 h-7 nav-pill-orange rounded-full flex items-center justify-center text-black"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </>
      )}

      {inspector === 'links' && (
        <div className="space-y-3">
          <div>
            <p className="text-[10px] uppercase text-zinc-500 font-semibold mb-1">
              Backlinks ({backlinks.length})
            </p>
            {backlinks.length === 0 ? (
              <p className="text-zinc-500">
                No other notes link to this note yet.
              </p>
            ) : (
              backlinks.map((b, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onOpenNoteByTitle?.(b.sourceNote.title)}
                  className="w-full text-left glass-pill rounded-xl p-2 mb-1.5 hover:border-white/20"
                >
                  <div className="font-medium text-[#A78BFA]">
                    {b.sourceNote.title}
                  </div>
                  <div className="text-[10px] text-zinc-400 truncate">
                    L{b.lineNumber}: {b.snippet}
                  </div>
                </button>
              ))
            )}
          </div>

          <div>
            <p className="text-[10px] uppercase text-zinc-500 font-semibold mb-1">
              Unlinked Mentions ({unlinkedMentions.length})
            </p>
            {unlinkedMentions.length === 0 ? (
              <p className="text-zinc-500">No unlinked mentions found.</p>
            ) : (
              unlinkedMentions.map((m, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-2 glass-pill rounded-xl p-2 mb-1.5"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-white truncate">
                      {m.sourceNote.title}
                    </div>
                    <div className="text-[10px] text-zinc-400 truncate">
                      {m.snippet}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLinkMention(m)}
                    className="shrink-0 px-2.5 py-1 rounded-full nav-pill-purple text-white text-[10px] font-semibold"
                  >
                    Link
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {inspector === 'history' && (
        <div className="space-y-1.5">
          {revisions.length === 0 ? (
            <p className="text-zinc-500">
              No saved revisions yet for this note.
            </p>
          ) : (
            revisions.map((rev) => (
              <div
                key={rev.id}
                className="flex items-center justify-between gap-2 glass-pill rounded-xl p-2"
              >
                <div className="min-w-0">
                  <div className="text-white font-medium truncate">
                    {rev.title}
                  </div>
                  <div className="text-[10px] text-zinc-500">
                    {formatDateTime(rev.createdAt)} · {rev.content.length} chars
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreRevision(rev.id)}
                  className="shrink-0 px-3 py-1 rounded-full bg-white text-black text-[10px] font-semibold"
                >
                  Restore
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {inspector === 'ai' && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => onRunContextualAi('summarize')}
              className="px-3 py-1.5 rounded-full nav-pill-purple text-white text-[11px] font-medium disabled:opacity-40"
            >
              Summarize Note
            </button>
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => onRunContextualAi('tasks')}
              className="px-3 py-1.5 rounded-full glass-pill text-white text-[11px] disabled:opacity-40"
            >
              Extract Tasks (- [ ])
            </button>
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => onRunContextualAi('links')}
              className="px-3 py-1.5 rounded-full glass-pill text-white text-[11px] disabled:opacity-40"
            >
              Suggest Links
            </button>
          </div>
          {aiStatus && (
            <div className="flex items-center justify-between text-[11px] text-zinc-300">
              <span>{aiStatus}</span>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="text-[#FF8C69] underline"
                >
                  Settings
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

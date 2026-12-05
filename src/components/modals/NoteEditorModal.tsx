import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  History,
  Link2,
  Maximize2,
  Minimize2,
  Pin,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FolderRecord,
  NotePropertyType,
  NotePropertyValue,
  NoteRecord,
} from '../../types/lax';
import { useLaxDb } from '../../context/LaxDbContext';
import { HybridMarkdownEditor } from '../../editor/HybridMarkdownEditor';
import {
  extractBacklinks,
  extractUnlinkedMentions,
  linkUnlinkedMentionInContent,
} from '../../markdown/parsers';
import { askLaxAi, isAiConfigured } from '../../services/aiService';
import { formatDateTime } from '../../utils/time';

interface NoteEditorModalProps {
  open: boolean;
  note: NoteRecord | null;
  defaultFolderId?: string | null;
  folders: FolderRecord[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    title: string;
    content: string;
    category: string;
    folderId: string | null;
    pinned: boolean;
    properties?: Record<string, NotePropertyValue>;
    propertyTypes?: Record<string, NotePropertyType>;
  }) => void;
  onDelete?: (id: string) => void;
  onOpenNoteByTitle?: (title: string) => void;
  onSelectTag?: (tag: string) => void;
  onOpenSettings?: () => void;
}

type InspectorTab = 'none' | 'properties' | 'links' | 'history' | 'ai';

export function NoteEditorModal({
  open,
  note,
  defaultFolderId = null,
  folders,
  onClose,
  onSave,
  onDelete,
  onOpenNoteByTitle,
  onSelectTag,
  onOpenSettings,
}: NoteEditorModalProps) {
  const {
    db,
    activeNotes,
    attachments,
    knownTags,
    addAttachment,
    createNote,
    updateNote,
    getNoteRevisions,
    restoreRevision,
  } = useLaxDb();

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [pinned, setPinned] = useState(false);
  const [properties, setProperties] = useState<Record<string, NotePropertyValue>>(
    {},
  );
  const [propertyTypes, setPropertyTypes] = useState<
    Record<string, NotePropertyType>
  >({});

  const [focusMode, setFocusMode] = useState(false);
  const [inspector, setInspector] = useState<InspectorTab>('none');
  const [newPropName, setNewPropName] = useState('');
  const [newPropType, setNewPropType] = useState<NotePropertyType>('text');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const flushEditorRef = useRef<(() => string) | null>(null);

  useEffect(() => {
    if (!open) return;
    if (note) {
      setTitle(note.title);
      setContent(note.content);
      setCategory(note.category);
      setFolderId(note.folderId);
      setPinned(note.pinned);
      setProperties(note.properties ?? {});
      setPropertyTypes(note.propertyTypes ?? {});
    } else {
      setTitle('');
      setContent('');
      setCategory('');
      setFolderId(defaultFolderId);
      setPinned(false);
      setProperties({});
      setPropertyTypes({});
    }
    setFocusMode(false);
    setInspector('none');
    setAiStatus(null);
    setError(null);
  }, [open, note, defaultFolderId]);

  const backlinks = useMemo(
    () => (inspector === 'links' && note ? extractBacklinks(note, activeNotes) : []),
    [inspector, note, activeNotes],
  );
  const unlinkedMentions = useMemo(
    () =>
      inspector === 'links' && note
        ? extractUnlinkedMentions(note, activeNotes)
        : [],
    [inspector, note, activeNotes],
  );
  const revisions = useMemo(
    () => (note ? getNoteRevisions(note.id) : []),
    [note, getNoteRevisions, db.revisions],
  );

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalContent = flushEditorRef.current
      ? flushEditorRef.current()
      : content;
    if (!title.trim() && !finalContent.trim()) {
      setError('Add a title or write some note content.');
      return;
    }
    onSave({
      id: note?.id,
      title,
      content: finalContent,
      category,
      folderId,
      pinned,
      properties,
      propertyTypes,
    });
    onClose();
  };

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
    setProperties((prev) => ({ ...prev, [key]: defaultVal }));
    setPropertyTypes((prev) => ({ ...prev, [key]: newPropType }));
    setNewPropName('');
  };

  const handleRunContextualAi = async (
    action: 'summarize' | 'tasks' | 'links',
  ) => {
    if (!isAiConfigured(db.profile.aiProvider)) {
      setAiStatus('Configure an AI provider in Settings first.');
      return;
    }
    const currentText = flushEditorRef.current
      ? flushEditorRef.current()
      : content;
    setAiBusy(true);
    setAiStatus(null);
    try {
      const otherTitles = activeNotes
        .filter((n) => n.id !== note?.id)
        .map((n) => `[[${n.title}]]`)
        .slice(0, 30)
        .join(', ');

      const prompt =
        action === 'summarize'
          ? 'Write a crisp 3-bullet summary of this note in Markdown.'
          : action === 'tasks'
            ? 'Extract concrete action items from this note ONLY as Markdown checklist lines (- [ ] Task).'
            : `Suggest up to 3 relevant [[Wikilinks]] from these existing notes (${otherTitles || 'none'}) and briefly say why.`;

      const reply = await askLaxAi({
        prompt,
        notes: [
          {
            id: note?.id ?? 'draft',
            title: title || 'Current Draft',
            content: currentText,
            category,
            folderId,
            pinned,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        config: db.profile.aiProvider,
      });

      const heading =
        action === 'summarize'
          ? '## Summary'
          : action === 'tasks'
            ? '## Action Items'
            : '## Related Links';
      setContent((prev) =>
        prev.trimEnd()
          ? `${prev.trimEnd()}\n\n${heading}\n${reply}`
          : `${heading}\n${reply}`,
      );
      setAiStatus('Inserted AI output into your note.');
    } catch (err) {
      setAiStatus(err instanceof Error ? err.message : 'AI action failed.');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={note ? 'Edit Note' : 'New Note'}
      className="absolute inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col safe-pt"
    >
      <form
        onSubmit={handleSubmit}
        className="flex flex-col h-full px-5 py-3 overflow-hidden"
      >
        {/* Top Bar */}
        <div className="shrink-0 flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close editor"
              className="w-10 h-10 glass-pill rounded-full flex items-center justify-center active:scale-95 transition-transform"
            >
              <X className="w-4 h-4 text-white" />
            </button>
            <button
              type="button"
              onClick={() => setFocusMode((f) => !f)}
              aria-label={focusMode ? 'Exit focus mode' : 'Enter focus mode'}
              className={`w-10 h-10 rounded-full flex items-center justify-center border ${
                focusMode
                  ? 'nav-pill-purple text-white border-transparent'
                  : 'glass-pill text-zinc-300 border-white/10'
              }`}
            >
              {focusMode ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!focusMode && (
              <>
                <button
                  type="button"
                  onClick={() => setPinned((p) => !p)}
                  aria-label={pinned ? 'Unpin note' : 'Pin note'}
                  className={`w-10 h-10 rounded-full flex items-center justify-center border transition-colors ${
                    pinned
                      ? 'nav-pill-orange text-black border-transparent'
                      : 'glass-pill text-white border-white/10'
                  }`}
                >
                  <Pin className="w-4 h-4" />
                </button>
                {note && onDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(note.id);
                      onClose();
                    }}
                    aria-label="Delete note"
                    className="w-10 h-10 glass-pill rounded-full flex items-center justify-center text-red-400 hover:bg-red-500/20"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </>
            )}
            <button
              type="submit"
              className="px-5 py-2.5 rounded-full nav-pill-orange text-black text-xs font-semibold active:scale-95 transition-transform"
            >
              Save
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-2 px-4 py-2 rounded-2xl bg-red-500/15 border border-red-500/30 text-xs text-red-200">
            {error}
          </div>
        )}

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Note title..."
          className="w-full bg-transparent text-xl font-semibold text-white placeholder:text-zinc-600 focus:outline-none mb-2"
        />

        {!focusMode && (
          <>
            <div className="grid grid-cols-2 gap-2.5 mb-2.5 shrink-0">
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Tag / category"
                className="glass-pill rounded-2xl px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
              />
              <select
                value={folderId ?? ''}
                onChange={(e) => setFolderId(e.target.value || null)}
                aria-label="Folder"
                className="glass-pill rounded-2xl px-3.5 py-2 text-xs text-white bg-zinc-950 focus:outline-none focus:border-white/30"
              >
                <option value="">No folder</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Progressive Disclosure Inspector Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-2 mb-1 shrink-0">
              {(
                [
                  {
                    id: 'properties',
                    label: `Properties (${Object.keys(properties).length})`,
                    icon: SlidersHorizontal,
                  },
                  {
                    id: 'links',
                    label:
                      inspector === 'links'
                        ? `Links (${backlinks.length + unlinkedMentions.length})`
                        : 'Links',
                    icon: Link2,
                  },
                  {
                    id: 'history',
                    label: `History (${revisions.length})`,
                    icon: History,
                  },
                  { id: 'ai', label: 'AI Tools', icon: Sparkles },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = inspector === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() =>
                      setInspector((cur) => (cur === tab.id ? 'none' : tab.id))
                    }
                    className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] border ${
                      active
                        ? 'bg-white text-black font-semibold border-transparent'
                        : 'glass-pill text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Collapsible Inspector Panel */}
        {!focusMode && inspector !== 'none' && (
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
                            setProperties((p) => ({
                              ...p,
                              [key]: e.target.checked,
                            }))
                          }
                        />
                      ) : (
                        <input
                          type={pType === 'date' ? 'date' : 'text'}
                          value={Array.isArray(val) ? val.join(', ') : String(val)}
                          onChange={(e) =>
                            setProperties((p) => ({
                              ...p,
                              [key]:
                                pType === 'tags'
                                  ? e.target.value
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter(Boolean)
                                  : e.target.value,
                            }))
                          }
                          className="flex-1 glass-pill rounded-xl px-2.5 py-1 text-xs text-white bg-zinc-950"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setProperties((p) => {
                            const copy = { ...p };
                            delete copy[key];
                            return copy;
                          })
                        }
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
                          onClick={() => {
                            if (!note) return;
                            updateNote(m.sourceNote.id, {
                              content: linkUnlinkedMentionInContent(
                                m.sourceNote.content,
                                note.title,
                              ),
                            });
                          }}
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
                    Snapshots are saved automatically when you edit this note.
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
                          {formatDateTime(rev.createdAt)} ·{' '}
                          {rev.content.length} chars
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const restored = restoreRevision(rev.id);
                          setTitle(restored.title);
                          setContent(restored.content);
                        }}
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
                    onClick={() => void handleRunContextualAi('summarize')}
                    className="px-3 py-1.5 rounded-full nav-pill-purple text-white text-[11px] font-medium disabled:opacity-40"
                  >
                    Summarize Note
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => void handleRunContextualAi('tasks')}
                    className="px-3 py-1.5 rounded-full glass-pill text-white text-[11px] disabled:opacity-40"
                  >
                    Extract Tasks (- [ ])
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => void handleRunContextualAi('links')}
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
        )}

        {/* Hybrid Live-Preview Markdown Editor */}
        <HybridMarkdownEditor
          value={content}
          onChange={setContent}
          allNotes={activeNotes}
          knownTags={knownTags}
          attachments={attachments}
          onAddAttachment={addAttachment}
          onOpenWikilink={(targetTitle) => {
            onOpenNoteByTitle?.(targetTitle);
          }}
          onCreateWikilinkNote={(newTitle) =>
            createNote({ title: newTitle, content: `# ${newTitle}\n\n` })
          }
          onFilterTag={onSelectTag}
          readingMeasure={db.profile.readingMeasure ?? 'comfortable'}
          flushPendingRef={flushEditorRef}
        />
      </form>
    </div>
  );
}

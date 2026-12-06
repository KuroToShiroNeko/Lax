import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  History,
  Link2,
  Maximize2,
  Minimize2,
  Pin,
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
import { useModalAccessibility } from '../../hooks/useModalAccessibility';
import { HybridMarkdownEditor } from '../../editor/HybridMarkdownEditor';
import {
  extractBacklinks,
  extractUnlinkedMentions,
  linkUnlinkedMentionInContent,
} from '../../markdown/parsers';
import { askLaxAi, isAiConfigured } from '../../services/aiService';
import {
  NoteInspectorPanel,
  type InspectorTab,
} from './NoteInspectorPanel';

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
  requestCloseRef?: React.MutableRefObject<(() => void) | null>;
}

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
  requestCloseRef,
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
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscardAction, setConfirmDiscardAction] = useState<
    { type: 'close' } | { type: 'navigate'; target: string } | null
  >(null);

  const flushEditorRef = useRef<(() => string) | null>(null);
  const peekEditorRef = useRef<(() => string) | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const initialSnapshotRef = useRef<string>('');

  useModalAccessibility(open, dialogRef);

  useEffect(() => {
    if (!open) return;
    setConfirmDiscardAction(null);
    if (note) {
      setTitle(note.title);
      setContent(note.content);
      setCategory(note.category);
      setFolderId(note.folderId);
      setPinned(note.pinned);
      setProperties(note.properties ?? {});
      setPropertyTypes(note.propertyTypes ?? {});
      initialSnapshotRef.current = JSON.stringify({
        title: note.title,
        content: note.content,
        category: note.category,
        folderId: note.folderId,
        pinned: note.pinned,
        properties: note.properties ?? {},
      });
    } else {
      setTitle('');
      setContent('');
      setCategory('');
      setFolderId(defaultFolderId);
      setPinned(false);
      setProperties({});
      setPropertyTypes({});
      initialSnapshotRef.current = JSON.stringify({
        title: '',
        content: '',
        category: '',
        folderId: defaultFolderId,
        pinned: false,
        properties: {},
      });
    }
    setFocusMode(false);
    setInspector('none');
    setAiStatus(null);
    setError(null);
  }, [open, note, defaultFolderId]);

  const backlinks = useMemo(
    () =>
      inspector === 'links' && note ? extractBacklinks(note, activeNotes) : [],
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

  const isEditorDirty = (): boolean => {
    const combined = peekEditorRef.current ? peekEditorRef.current() : content;
    const currentSnapshot = JSON.stringify({
      title,
      content: combined,
      category,
      folderId,
      pinned,
      properties,
    });
    return currentSnapshot !== initialSnapshotRef.current;
  };

  const handleRequestClose = () => {
    if (isEditorDirty()) {
      setConfirmDiscardAction({ type: 'close' });
      return;
    }
    onClose();
  };

  useEffect(() => {
    if (!requestCloseRef) return;
    requestCloseRef.current = handleRequestClose;
    return () => {
      requestCloseRef.current = null;
    };
  });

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
            properties,
            attachmentIds: note?.attachmentIds,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
        attachments,
        config: db.profile.aiProvider,
      });

      const heading =
        action === 'summarize'
          ? '## Summary'
          : action === 'tasks'
            ? '## Action Items'
            : '## Related Links';
      const nextWithAi = currentText.trimEnd()
        ? `${currentText.trimEnd()}\n\n${heading}\n${reply}`
        : `${heading}\n${reply}`;
      setContent(nextWithAi);
      setAiStatus('Inserted AI output into your note.');
    } catch (err) {
      setAiStatus(err instanceof Error ? err.message : 'AI action failed.');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={note ? 'Edit Note' : 'New Note'}
      className="absolute inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col safe-pt"
    >
      <form
        onSubmit={handleSubmit}
        className="flex flex-col h-full px-5 py-3 overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRequestClose}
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

        {confirmDiscardAction && (
          <div
            role="alert"
            className="mb-2 px-4 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-xs text-amber-100 flex items-center justify-between gap-2"
          >
            <span>
              {confirmDiscardAction.type === 'navigate'
                ? `Discard unsaved changes and open "${confirmDiscardAction.target}"?`
                : 'Discard unsaved changes?'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscardAction(null)}
                className="px-3 py-1 rounded-full glass-pill text-[11px] font-medium text-white"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmDiscardAction;
                  setConfirmDiscardAction(null);
                  if (action.type === 'navigate') {
                    onOpenNoteByTitle?.(action.target);
                  } else {
                    onClose();
                  }
                }}
                className="px-3 py-1 rounded-full bg-red-500 text-white text-[11px] font-semibold"
              >
                Discard
              </button>
            </div>
          </div>
        )}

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

            <NoteInspectorPanel
              inspector={inspector}
              properties={properties}
              propertyTypes={propertyTypes}
              onChangeProperties={(nextProps, nextTypes) => {
                setProperties(nextProps);
                if (nextTypes) setPropertyTypes(nextTypes);
              }}
              backlinks={backlinks}
              unlinkedMentions={unlinkedMentions}
              onOpenNoteByTitle={onOpenNoteByTitle}
              onLinkMention={(m) => {
                if (!note) return;
                updateNote(m.sourceNote.id, {
                  content: linkUnlinkedMentionInContent(
                    m.sourceNote.content,
                    note.title,
                  ),
                });
              }}
              revisions={revisions}
              onRestoreRevision={(revId) => {
                const restored = restoreRevision(revId);
                const nextProps = restored.properties ?? {};
                setTitle(restored.title);
                setContent(restored.content);
                setProperties(nextProps);
                setPropertyTypes(restored.propertyTypes ?? {});
                initialSnapshotRef.current = JSON.stringify({
                  title: restored.title,
                  content: restored.content,
                  category,
                  folderId,
                  pinned,
                  properties: nextProps,
                });
              }}
              aiBusy={aiBusy}
              aiStatus={aiStatus}
              onRunContextualAi={(action) => void handleRunContextualAi(action)}
              onOpenSettings={onOpenSettings}
            />
          </>
        )}

        <HybridMarkdownEditor
          value={content}
          onChange={setContent}
          allNotes={activeNotes}
          knownTags={knownTags}
          attachments={attachments}
          onAddAttachment={addAttachment}
          onOpenWikilink={(targetTitle) => {
            if (isEditorDirty()) {
              setConfirmDiscardAction({ type: 'navigate', target: targetTitle });
              return;
            }
            onOpenNoteByTitle?.(targetTitle);
          }}
          onCreateWikilinkNote={(newTitle) =>
            createNote({ title: newTitle, content: `# ${newTitle}\n\n` })
          }
          onFilterTag={onSelectTag}
          readingMeasure={db.profile.readingMeasure ?? 'comfortable'}
          flushPendingRef={flushEditorRef}
          peekPendingRef={peekEditorRef}
        />
      </form>
    </div>
  );
}

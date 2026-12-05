import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Paperclip,
  Pin,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import { useLaxDb } from '../context/LaxDbContext';
import { NoteCard } from '../components/home/NoteCard';
import { WindowedList } from '../components/common/WindowedList';
import type { NoteRecord } from '../types/lax';
import type { TagTreeNode } from '../markdown/parsers';
import { searchNotes, semanticSearchNotes } from '../search/searchEngine';
import { extractAttachmentTextWithAi } from '../utils/attachments';

interface DiscoverViewProps {
  onOpenNote: (note: NoteRecord) => void;
  initialTagFilter?: string;
}

export function DiscoverView({
  onOpenNote,
  initialTagFilter = '',
}: DiscoverViewProps) {
  const {
    db,
    activeNotes,
    activeFolders,
    attachments,
    vaultIndex,
    tagTree,
    updateAttachmentText,
  } = useLaxDb();

  const [searchInput, setSearchInput] = useState(
    initialTagFilter ? `tag:#${initialTagFilter}` : '',
  );
  const [debouncedQuery, setDebouncedQuery] = useState(searchInput);
  const [semanticMode, setSemanticMode] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [showTagsTree, setShowTagsTree] = useState(true);
  const [showAttachments, setShowAttachments] = useState(false);
  const [ocrBusyId, setOcrBusyId] = useState<string | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  useEffect(() => {
    if (initialTagFilter) {
      const next = `tag:#${initialTagFilter}`;
      setSearchInput(next);
      setDebouncedQuery(next);
    }
  }, [initialTagFilter]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchInput), 100);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const searchHits = useMemo(() => {
    const baseQuery = [pinnedOnly ? 'is:pinned' : '', debouncedQuery.trim()]
      .filter(Boolean)
      .join(' ');

    if (semanticMode && debouncedQuery.trim()) {
      return semanticSearchNotes({
        notes: activeNotes,
        attachments,
        query: debouncedQuery,
        index: vaultIndex,
      });
    }

    return searchNotes({
      notes: activeNotes,
      folders: activeFolders,
      attachments,
      rawQuery: baseQuery,
      index: vaultIndex,
    });
  }, [
    activeNotes,
    activeFolders,
    attachments,
    vaultIndex,
    debouncedQuery,
    semanticMode,
    pinnedOnly,
  ]);

  const folderNameMap = useMemo(
    () => new Map(activeFolders.map((f) => [f.id, f.name])),
    [activeFolders],
  );

  const renderTagNode = (node: TagTreeNode, depth = 0) => (
    <div key={node.fullPath} style={{ paddingLeft: depth * 12 }}>
      <button
        type="button"
        onClick={() => {
          const next = `tag:#${node.fullPath}`;
          setSearchInput(next);
          setDebouncedQuery(next);
        }}
        className="w-full flex items-center justify-between py-1.5 px-2 rounded-xl text-xs hover:bg-white/10 text-left"
      >
        <span className="flex items-center gap-1.5 text-zinc-200 truncate">
          {node.children.length > 0 && (
            <ChevronRight className="w-3 h-3 text-zinc-500" />
          )}
          <span className="text-[#FF8C69]">#{node.segment}</span>
        </span>
        <span className="text-[10px] text-zinc-500">{node.totalCount}</span>
      </button>
      {node.children.map((child) => renderTagNode(child, depth + 1))}
    </div>
  );

  return (
    <div className="flex-1 flex flex-col overflow-hidden px-7 pt-4">
      <div className="mb-4">
        <h1 className="text-xl font-semibold text-white">Search & Explorer</h1>
        <p className="text-[11px] text-zinc-500">
          Indexed search, operators (tag:, is:task, updated:7d, in:), nested tags
        </p>
      </div>

      <div className="relative mb-3">
        <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search or filter: tag:#work is:task updated:7d"
          className="w-full glass-pill rounded-full pl-11 pr-4 py-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
        />
      </div>

      <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar mb-4 shrink-0">
        <button
          type="button"
          onClick={() => setSemanticMode((m) => !m)}
          className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs border transition-colors ${
            semanticMode
              ? 'nav-pill-purple text-white border-transparent font-semibold'
              : 'glass-pill text-zinc-300'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Semantic
        </button>

        <button
          type="button"
          onClick={() => setPinnedOnly((p) => !p)}
          className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs border transition-colors ${
            pinnedOnly
              ? 'nav-pill-orange text-black font-semibold border-transparent'
              : 'glass-pill text-zinc-300'
          }`}
        >
          <Pin className="w-3.5 h-3.5" />
          Pinned
        </button>

        <button
          type="button"
          onClick={() => setShowTagsTree((v) => !v)}
          className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs border ${
            showTagsTree
              ? 'bg-white text-black font-semibold border-transparent'
              : 'glass-pill text-zinc-300'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          Tags ({tagTree.length})
        </button>

        <button
          type="button"
          onClick={() => setShowAttachments((v) => !v)}
          className={`shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs border ${
            showAttachments
              ? 'bg-white text-black font-semibold border-transparent'
              : 'glass-pill text-zinc-300'
          }`}
        >
          <Paperclip className="w-3.5 h-3.5" />
          Files ({attachments.length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto hide-scrollbar pb-32 space-y-4">
        {showTagsTree && tagTree.length > 0 && (
          <div className="glass-folder rounded-[24px] p-3.5 space-y-1">
            <div className="flex items-center justify-between px-2 pb-1">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                Nested Tag Hierarchy
              </span>
              {searchInput.includes('tag:') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedQuery('');
                  }}
                  className="text-[10px] text-[#A78BFA]"
                >
                  Clear
                </button>
              )}
            </div>
            {tagTree.map((node) => renderTagNode(node))}
          </div>
        )}

        {showAttachments && (
          <div className="glass-folder rounded-[24px] p-4 space-y-2.5">
            <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
              Local Attachments & OCR Index ({attachments.length})
            </div>
            {ocrError && <p className="text-xs text-red-300">{ocrError}</p>}
            {attachments.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Paste or drop images/PDFs into any note to index them locally.
              </p>
            ) : (
              attachments.map((att) => (
                <div
                  key={att.id}
                  className="glass-pill rounded-2xl p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">
                      {att.name}
                    </p>
                    <p className="text-[10px] text-zinc-500 truncate">
                      {att.extractedText || 'Indexed by filename'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={ocrBusyId === att.id}
                    onClick={async () => {
                      setOcrBusyId(att.id);
                      setOcrError(null);
                      try {
                        const text = await extractAttachmentTextWithAi(
                          att,
                          db.profile.aiProvider,
                        );
                        updateAttachmentText(att.id, text);
                      } catch (err) {
                        setOcrError(
                          err instanceof Error ? err.message : 'OCR failed.',
                        );
                      } finally {
                        setOcrBusyId(null);
                      }
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-full nav-pill-purple text-white text-[10px] font-semibold disabled:opacity-40"
                  >
                    {ocrBusyId === att.id ? 'Indexing...' : 'AI Index'}
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {searchHits.length === 0 ? (
          <div className="glass-pill rounded-[24px] p-8 text-center">
            <p className="text-sm font-medium text-white mb-1">
              {activeNotes.length === 0
                ? 'Your library is empty'
                : 'No notes match your search'}
            </p>
            <p className="text-xs text-zinc-500">
              Try operators like <code className="text-[#FF8C69]">is:task</code>{' '}
              or <code className="text-[#FF8C69]">updated:7d</code>.
            </p>
          </div>
        ) : (
          <WindowedList
            items={searchHits}
            keyExtractor={(hit) => hit.note.id}
            className="space-y-4"
            renderItem={(hit) => (
              <div className="space-y-1">
                <NoteCard
                  note={hit.note}
                  folderName={
                    hit.note.folderId
                      ? folderNameMap.get(hit.note.folderId) ?? null
                      : null
                  }
                  onOpen={onOpenNote}
                />
                {debouncedQuery.trim() && hit.snippet && (
                  <p className="px-3 text-[10px] text-zinc-400 truncate">
                    Match ({hit.matchedFields.join(', ')}): {hit.snippet}
                  </p>
                )}
              </div>
            )}
          />
        )}
      </div>
    </div>
  );
}

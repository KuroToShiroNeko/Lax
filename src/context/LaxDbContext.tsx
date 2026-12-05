import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  laxDb,
  type CreateAttachmentInput,
  type CreateChatMessageInput,
  type CreateFolderInput,
  type CreateNoteInput,
  type CreatePodcastInput,
  type NoteQueryOptions,
  type UpdateNotePatch,
} from '../db/laxDb';
import { LAX_DB_STORAGE_KEY } from '../db/schema';
import type {
  AttachmentRecord,
  FolderRecord,
  LaxDatabase,
  NoteRecord,
  NoteRevisionRecord,
  PodcastRecord,
  UserProfile,
} from '../types/lax';
import type {
  ParsedTaskItem,
  TagTreeNode,
  TaskPriority,
} from '../markdown/parsers';
import { VaultSearchIndex } from '../search/vaultIndex';
import {
  buildWidgetSnapshot,
  consumePendingWidgetToggles,
  subscribeWidgetEvents,
  syncWidgetSnapshot,
  type PendingWidgetToggle,
} from '../native/widgetBridge';

interface LaxDbContextValue {
  db: LaxDatabase;
  activeFolders: FolderRecord[];
  activeNotes: NoteRecord[];
  attachments: AttachmentRecord[];
  vaultIndex: VaultSearchIndex;
  knownTags: string[];
  tagTree: TagTreeNode[];
  allTasks: ParsedTaskItem[];
  vaultLocked: boolean;
  persistenceError: string | null;
  clearPersistenceError: () => void;
  unreadNotificationsCount: number;
  updateProfile: (patch: Partial<UserProfile>) => UserProfile;
  createFolder: (input: CreateFolderInput) => FolderRecord;
  renameFolder: (id: string, name: string) => FolderRecord;
  deleteFolder: (id: string) => void;
  queryNotes: (options?: NoteQueryOptions) => NoteRecord[];
  getOrCreateDailyNote: (dateStr?: string) => NoteRecord;
  createNote: (input: CreateNoteInput) => NoteRecord;
  updateNote: (id: string, patch: UpdateNotePatch) => NoteRecord;
  deleteNote: (id: string) => void;
  toggleTaskAtLine: (
    noteId: string,
    lineIndex: number,
    checked: boolean,
  ) => NoteRecord;
  updateTaskMetadataAtLine: (
    noteId: string,
    lineIndex: number,
    patch: { dueDate?: string | null; priority?: TaskPriority },
  ) => NoteRecord;
  getNoteRevisions: (noteId: string) => NoteRevisionRecord[];
  restoreRevision: (revisionId: string) => NoteRecord;
  addAttachment: (input: CreateAttachmentInput) => AttachmentRecord;
  updateAttachmentText: (id: string, text: string) => void;
  deleteAttachment: (id: string) => void;
  createPodcast: (input: CreatePodcastInput) => PodcastRecord;
  deletePodcast: (id: string) => void;
  appendChatMessage: (input: CreateChatMessageInput) => void;
  clearChat: () => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  exportJson: (options?: { includeSecrets?: boolean }) => string;
  importJson: (json: string, merge?: boolean) => void;
  exportZipBytes: () => Uint8Array;
  importZipBytes: (bytes: Uint8Array) => { importedNotes: number };
  importMarkdownFiles: (
    files: Array<{ name: string; content: string }>,
  ) => { importedNotes: number };
  enableVaultLock: (passphrase: string, encryptAtRest?: boolean) => Promise<void>;
  unlockVault: (passphrase: string) => Promise<boolean>;
  lockVault: () => void;
  disableVaultLock: () => Promise<void>;
  resetDatabase: () => void;
}

const LaxDbContext = createContext<LaxDbContextValue | null>(null);

async function applyPendingWidgetToggles(): Promise<void> {
  if (laxDb.vaultSecurity.isLocked()) return;
  const pending: PendingWidgetToggle[] = await consumePendingWidgetToggles();
  for (const item of pending) {
    try {
      const note = laxDb.notesRepo.getById(item.noteId);
      if (!note) continue;
      let targetLine = item.lineIndex;
      const lines = note.content.split('\n');
      const lineMatches =
        targetLine >= 0 &&
        targetLine < lines.length &&
        /^\s*[-*+]\s+\[[ xX]\]\s+/.test(lines[targetLine]) &&
        (!item.taskText ||
          lines[targetLine].toLowerCase().includes(item.taskText.toLowerCase()));
      if (!lineMatches && item.taskText) {
        const needle = item.taskText.toLowerCase();
        const foundIdx = lines.findIndex(
          (l) =>
            /^\s*[-*+]\s+\[[ xX]\]\s+/.test(l) &&
            l.toLowerCase().includes(needle),
        );
        if (foundIdx === -1) continue;
        targetLine = foundIdx;
      }
      laxDb.notesRepo.toggleTaskAtLine(item.noteId, targetLine, item.checked);
    } catch {
      // Ignore stale widget task references if note or line was deleted
    }
  }
}

export function LaxDbProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<LaxDatabase>(() => laxDb.read());
  const [vaultLocked, setVaultLocked] = useState<boolean>(
    () =>
      laxDb.vaultSecurity.isLocked() ||
      Boolean(laxDb.read().profile.vaultSecurity?.enabled),
  );
  const indexRef = useRef<VaultSearchIndex>(new VaultSearchIndex());
  const [widgetSyncReady, setWidgetSyncReady] = useState(false);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    void laxDb.hydrateFromIndexedDb().then(async ({ db: hydrated, locked }) => {
      if (!mounted) return;
      setDb(hydrated);
      if (locked || hydrated.profile.vaultSecurity?.enabled) {
        setVaultLocked(true);
      } else {
        await applyPendingWidgetToggles();
      }
      if (mounted) {
        setWidgetSyncReady(true);
      }
    });

    const unsubscribe = laxDb.subscribe((nextDb) => {
      setDb(nextDb);
    });
    const unsubscribePersistenceError = laxDb.subscribePersistenceError(
      (message) => {
        setPersistenceError(message);
      },
    );
    const unsubscribeWidget = subscribeWidgetEvents({
      onTaskToggled: () => {
        void applyPendingWidgetToggles();
      },
    });
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void applyPendingWidgetToggles();
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === LAX_DB_STORAGE_KEY || event.key === null) {
        setDb(laxDb.read());
      }
    };
    const onBeforeUnload = () => {
      void laxDb.flushPersistence();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mounted = false;
      unsubscribe();
      unsubscribePersistenceError();
      unsubscribeWidget();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const value = useMemo<LaxDbContextValue>(() => {
    const activeFolders = db.folders
      .filter((f) => !f.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const activeNotes = db.notes
      .filter((n) => !n.deletedAt)
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });

    const attachments = db.attachments ?? [];
    indexRef.current.sync(activeNotes, activeFolders, attachments);

    return {
      db,
      activeFolders,
      activeNotes,
      attachments,
      vaultIndex: indexRef.current,
      knownTags: indexRef.current.getKnownTags(),
      tagTree: indexRef.current.getTagTree(),
      allTasks: indexRef.current.getAllTasks(),
      vaultLocked,
      persistenceError,
      clearPersistenceError: () => setPersistenceError(null),
      unreadNotificationsCount: db.notifications.filter((n) => !n.read).length,
      updateProfile: (patch) => laxDb.profileRepo.update(patch),
      createFolder: (input) => laxDb.foldersRepo.create(input),
      renameFolder: (id, name) => laxDb.foldersRepo.rename(id, name),
      deleteFolder: (id) => laxDb.foldersRepo.delete(id),
      queryNotes: (options) => laxDb.notesRepo.list(options),
      getOrCreateDailyNote: (dateStr) =>
        laxDb.notesRepo.getOrCreateDailyNote(dateStr),
      createNote: (input) => laxDb.notesRepo.create(input),
      updateNote: (id, patch) => laxDb.notesRepo.update(id, patch),
      deleteNote: (id) => laxDb.notesRepo.delete(id),
      toggleTaskAtLine: (noteId, lineIndex, checked) =>
        laxDb.notesRepo.toggleTaskAtLine(noteId, lineIndex, checked),
      updateTaskMetadataAtLine: (noteId, lineIndex, patch) =>
        laxDb.notesRepo.updateTaskMetadataAtLine(noteId, lineIndex, patch),
      getNoteRevisions: (noteId) => laxDb.revisionsRepo.listForNote(noteId),
      restoreRevision: (revisionId) => laxDb.revisionsRepo.restore(revisionId),
      addAttachment: (input) => laxDb.attachmentsRepo.add(input),
      updateAttachmentText: (id, text) =>
        laxDb.attachmentsRepo.updateExtractedText(id, text),
      deleteAttachment: (id) => laxDb.attachmentsRepo.delete(id),
      createPodcast: (input) => laxDb.podcastsRepo.create(input),
      deletePodcast: (id) => laxDb.podcastsRepo.delete(id),
      appendChatMessage: (input) => {
        laxDb.chatRepo.append(input);
      },
      clearChat: () => laxDb.chatRepo.clear(),
      markAllNotificationsRead: () => laxDb.notificationsRepo.markAllRead(),
      clearNotifications: () => laxDb.notificationsRepo.clear(),
      exportJson: (options) => laxDb.exportJson(options),
      importJson: (json, merge) => {
        laxDb.importJson(json, merge);
      },
      exportZipBytes: () => laxDb.exportZipBytes(),
      importZipBytes: (bytes) => laxDb.importZipBytes(bytes),
      importMarkdownFiles: (files) => laxDb.importMarkdownFiles(files),
      enableVaultLock: async (passphrase, encryptAtRest = true) => {
        await laxDb.vaultSecurity.enable(passphrase, encryptAtRest);
        setVaultLocked(false);
      },
      unlockVault: async (passphrase) => {
        const ok = await laxDb.vaultSecurity.unlock(passphrase);
        if (ok) {
          setVaultLocked(false);
          await applyPendingWidgetToggles();
        }
        return ok;
      },
      lockVault: () => {
        laxDb.vaultSecurity.lock();
        setVaultLocked(true);
      },
      disableVaultLock: async () => {
        await laxDb.vaultSecurity.disable();
        setVaultLocked(false);
        await laxDb.flushPersistence();
      },
      resetDatabase: () => {
        laxDb.resetDatabase();
        setVaultLocked(false);
      },
    };
  }, [db, vaultLocked, persistenceError]);

  useEffect(() => {
    if (!widgetSyncReady) return;
    void syncWidgetSnapshot(
      buildWidgetSnapshot({
        notes: value.activeNotes,
        tasks: value.allTasks,
        vaultLocked,
      }),
    );
  }, [widgetSyncReady, value.activeNotes, value.allTasks, vaultLocked]);

  return <LaxDbContext.Provider value={value}>{children}</LaxDbContext.Provider>;
}

export function useLaxDb(): LaxDbContextValue {
  const ctx = useContext(LaxDbContext);
  if (!ctx) {
    throw new Error('useLaxDb must be used inside LaxDbProvider');
  }
  return ctx;
}

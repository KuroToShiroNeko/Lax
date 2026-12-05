import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  laxDb,
  type CreateChatMessageInput,
  type CreateFolderInput,
  type CreateNoteInput,
  type CreatePodcastInput,
  type NoteQueryOptions,
  type UpdateNotePatch,
} from '../db/laxDb';
import { LAX_DB_STORAGE_KEY } from '../db/schema';
import type {
  FolderRecord,
  LaxDatabase,
  NoteRecord,
  PodcastRecord,
  UserProfile,
} from '../types/lax';

interface LaxDbContextValue {
  db: LaxDatabase;
  unreadNotificationsCount: number;
  updateProfile: (patch: Partial<UserProfile>) => UserProfile;
  createFolder: (input: CreateFolderInput) => FolderRecord;
  renameFolder: (id: string, name: string) => FolderRecord;
  deleteFolder: (id: string) => void;
  queryNotes: (options?: NoteQueryOptions) => NoteRecord[];
  createNote: (input: CreateNoteInput) => NoteRecord;
  updateNote: (id: string, patch: UpdateNotePatch) => NoteRecord;
  deleteNote: (id: string) => void;
  createPodcast: (input: CreatePodcastInput) => PodcastRecord;
  deletePodcast: (id: string) => void;
  appendChatMessage: (input: CreateChatMessageInput) => void;
  clearChat: () => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  exportJson: () => string;
  importJson: (json: string) => void;
  resetDatabase: () => void;
}

const LaxDbContext = createContext<LaxDbContextValue | null>(null);

export function LaxDbProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<LaxDatabase>(() => laxDb.read());

  useEffect(() => {
    const unsubscribe = laxDb.subscribe((nextDb) => {
      setDb(nextDb);
    });
    const onStorage = (event: StorageEvent) => {
      if (event.key === LAX_DB_STORAGE_KEY || event.key === null) {
        setDb(laxDb.read());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      unsubscribe();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const value = useMemo<LaxDbContextValue>(
    () => ({
      db,
      unreadNotificationsCount: db.notifications.filter((n) => !n.read).length,
      updateProfile: (patch) => laxDb.profileRepo.update(patch),
      createFolder: (input) => laxDb.foldersRepo.create(input),
      renameFolder: (id, name) => laxDb.foldersRepo.rename(id, name),
      deleteFolder: (id) => laxDb.foldersRepo.delete(id),
      queryNotes: (options) => laxDb.notesRepo.list(options),
      createNote: (input) => laxDb.notesRepo.create(input),
      updateNote: (id, patch) => laxDb.notesRepo.update(id, patch),
      deleteNote: (id) => laxDb.notesRepo.delete(id),
      createPodcast: (input) => laxDb.podcastsRepo.create(input),
      deletePodcast: (id) => laxDb.podcastsRepo.delete(id),
      appendChatMessage: (input) => {
        laxDb.chatRepo.append(input);
      },
      clearChat: () => laxDb.chatRepo.clear(),
      markAllNotificationsRead: () => laxDb.notificationsRepo.markAllRead(),
      clearNotifications: () => laxDb.notificationsRepo.clear(),
      exportJson: () => laxDb.exportJson(),
      importJson: (json) => {
        laxDb.importJson(json);
      },
      resetDatabase: () => {
        laxDb.resetDatabase();
      },
    }),
    [db],
  );

  return <LaxDbContext.Provider value={value}>{children}</LaxDbContext.Provider>;
}

export function useLaxDb(): LaxDbContextValue {
  const ctx = useContext(LaxDbContext);
  if (!ctx) {
    throw new Error('useLaxDb must be used inside LaxDbProvider');
  }
  return ctx;
}

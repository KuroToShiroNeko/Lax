import {
  getAllNoteTags,
  toggleTaskLineInContent,
  updateTaskMetadataInContent,
  type TaskPriority,
} from '../../markdown/parsers';
import type {
  FolderRecord,
  NotePropertyType,
  NotePropertyValue,
  NoteRecord,
  NoteRevisionRecord,
  UserProfile,
} from '../../types/lax';
import { getLocalIsoDate } from '../../utils/time';
import { generateUlid } from '../../utils/ulid';
import type { RepoRuntime } from './types';

export interface CreateFolderInput {
  name: string;
}

export interface CreateNoteInput {
  id?: string;
  title: string;
  content: string;
  category?: string;
  folderId?: string | null;
  pinned?: boolean;
  isDaily?: boolean;
  dailyDate?: string | null;
  properties?: Record<string, NotePropertyValue>;
  propertyTypes?: Record<string, NotePropertyType>;
  attachmentIds?: string[];
}

export interface UpdateNotePatch {
  title?: string;
  content?: string;
  category?: string;
  folderId?: string | null;
  pinned?: boolean;
  properties?: Record<string, NotePropertyValue>;
  propertyTypes?: Record<string, NotePropertyType>;
  attachmentIds?: string[];
}

export interface NoteQueryOptions {
  folderId?: string | null;
  category?: string;
  tag?: string;
  search?: string;
  pinnedOnly?: boolean;
  limit?: number;
}

export function createProfileRepo(rt: RepoRuntime) {
  return {
    get(): UserProfile {
      return rt.read().profile;
    },
    update(patch: Partial<UserProfile>): UserProfile {
      const next = rt.mutate((db) => ({
        ...db,
        profile: {
          ...db.profile,
          ...patch,
          displayName:
            patch.displayName !== undefined
              ? patch.displayName.trim()
              : db.profile.displayName,
        },
      }));
      return next.profile;
    },
  };
}

export function createFoldersRepo(rt: RepoRuntime) {
  return {
    list(): FolderRecord[] {
      return [...rt.read().folders]
        .filter((f) => !f.deletedAt)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    getById(id: string): FolderRecord | null {
      return rt.read().folders.find((f) => f.id === id && !f.deletedAt) ?? null;
    },
    create(input: CreateFolderInput): FolderRecord {
      const trimmed = input.name.trim();
      if (!trimmed) throw new Error('Folder name cannot be empty.');
      let created: FolderRecord | null = null;
      rt.mutate((db, nowIso) => {
        created = {
          id: generateUlid(),
          name: trimmed,
          revision: 1,
          deviceId: db.meta.deviceId,
          deletedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return {
          ...db,
          folders: [created, ...db.folders],
          notifications: rt.pushNotification(
            db,
            'Folder created',
            `Created folder "${trimmed}".`,
            nowIso,
          ),
        };
      });
      if (!created) throw new Error('Failed to create folder.');
      return created;
    },
    rename(id: string, name: string): FolderRecord {
      const trimmed = name.trim();
      if (!trimmed) throw new Error('Folder name cannot be empty.');
      let updatedRecord: FolderRecord | null = null;
      rt.mutate((db, nowIso) => {
        const folders = db.folders.map((folder) => {
          if (folder.id !== id) return folder;
          updatedRecord = {
            ...folder,
            name: trimmed,
            revision: (folder.revision ?? 1) + 1,
            deviceId: db.meta.deviceId,
            updatedAt: nowIso,
          };
          return updatedRecord;
        });
        return { ...db, folders };
      });
      if (!updatedRecord) throw new Error('Folder not found.');
      return updatedRecord;
    },
    delete(id: string): void {
      rt.mutate((db, nowIso) => {
        const target = db.folders.find((f) => f.id === id && !f.deletedAt);
        return {
          ...db,
          folders: db.folders.map((f) =>
            f.id === id
              ? {
                  ...f,
                  deletedAt: nowIso,
                  revision: (f.revision ?? 1) + 1,
                  updatedAt: nowIso,
                }
              : f,
          ),
          notes: db.notes.map((note) =>
            note.folderId === id
              ? {
                  ...note,
                  folderId: null,
                  revision: (note.revision ?? 1) + 1,
                  updatedAt: nowIso,
                }
              : note,
          ),
          notifications: target
            ? rt.pushNotification(
                db,
                'Folder removed',
                `Deleted folder "${target.name}". Notes inside remain in My Notes.`,
                nowIso,
              )
            : db.notifications,
        };
      });
    },
  };
}

export function createNotesRepo(rt: RepoRuntime) {
  const notesRepo = {
    list(options: NoteQueryOptions = {}): NoteRecord[] {
      let items = [...rt.read().notes].filter((n) => !n.deletedAt);
      if (options.folderId !== undefined) {
        items = items.filter((n) => n.folderId === options.folderId);
      }
      if (options.category) {
        const targetCategory = options.category.trim().toLowerCase();
        items = items.filter(
          (n) => n.category.trim().toLowerCase() === targetCategory,
        );
      }
      if (options.tag) {
        const targetTag = options.tag.trim().replace(/^#/, '').toLowerCase();
        items = items.filter((n) =>
          getAllNoteTags(n).some(
            (t) =>
              t.toLowerCase() === targetTag ||
              t.toLowerCase().startsWith(`${targetTag}/`),
          ),
        );
      }
      if (options.pinnedOnly) {
        items = items.filter((n) => n.pinned);
      }
      if (options.search && options.search.trim()) {
        const query = options.search.trim().toLowerCase();
        items = items.filter(
          (n) =>
            n.title.toLowerCase().includes(query) ||
            n.content.toLowerCase().includes(query) ||
            n.category.toLowerCase().includes(query),
        );
      }
      items.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
      if (options.limit && options.limit > 0) {
        return items.slice(0, options.limit);
      }
      return items;
    },
    getById(id: string): NoteRecord | null {
      return rt.read().notes.find((n) => n.id === id && !n.deletedAt) ?? null;
    },
    getOrCreateDailyNote(dateStr = getLocalIsoDate()): NoteRecord {
      const existing = rt.read().notes.find(
        (n) =>
          !n.deletedAt &&
          ((n.isDaily && n.dailyDate === dateStr) || n.title === dateStr),
      );
      if (existing) return existing;

      return notesRepo.create({
        title: dateStr,
        content: `# ${dateStr}\n\n- [ ] `,
        category: 'Daily',
        isDaily: true,
        dailyDate: dateStr,
        properties: { Date: dateStr, Status: 'Active' },
        propertyTypes: { Date: 'date', Status: 'select' },
      });
    },
    create(input: CreateNoteInput): NoteRecord {
      const title = input.title.trim();
      const content = input.content;
      if (!title && !content.trim()) {
        throw new Error('Note must have a title or content.');
      }
      let created: NoteRecord | null = null;
      rt.mutate((db, nowIso) => {
        created = {
          id: input.id ?? generateUlid(),
          title: title || 'Untitled Note',
          content,
          category: input.category?.trim() ?? '',
          folderId: input.folderId ?? null,
          pinned: Boolean(input.pinned),
          isDaily: input.isDaily ?? false,
          dailyDate: input.dailyDate ?? null,
          properties: input.properties ?? {},
          propertyTypes: input.propertyTypes ?? {},
          attachmentIds: input.attachmentIds ?? [],
          revision: 1,
          deviceId: db.meta.deviceId,
          deletedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const initialRev: NoteRevisionRecord = {
          id: generateUlid(),
          noteId: created.id,
          title: created.title,
          content: created.content,
          properties: created.properties,
          createdAt: nowIso,
        };
        return {
          ...db,
          notes: [created, ...db.notes],
          revisions: [initialRev, ...(db.revisions ?? [])].slice(0, 300),
          notifications: rt.pushNotification(
            db,
            'Note saved',
            `Saved "${created.title}".`,
            nowIso,
          ),
        };
      });
      if (!created) throw new Error('Failed to create note.');
      return created;
    },
    update(id: string, patch: UpdateNotePatch): NoteRecord {
      let updatedNote: NoteRecord | null = null;
      rt.mutate((db, nowIso) => {
        const revisions = [...(db.revisions ?? [])];
        const notes = db.notes.map((note) => {
          if (note.id !== id) return note;
          const nextTitle =
            patch.title !== undefined
              ? patch.title.trim() || 'Untitled Note'
              : note.title;
          const nextContent =
            patch.content !== undefined ? patch.content : note.content;
          const changedBody =
            nextTitle !== note.title || nextContent !== note.content;

          updatedNote = {
            ...note,
            title: nextTitle,
            content: nextContent,
            category:
              patch.category !== undefined
                ? patch.category.trim()
                : note.category,
            folderId:
              patch.folderId !== undefined ? patch.folderId : note.folderId,
            pinned: patch.pinned !== undefined ? patch.pinned : note.pinned,
            properties:
              patch.properties !== undefined
                ? patch.properties
                : note.properties,
            propertyTypes:
              patch.propertyTypes !== undefined
                ? patch.propertyTypes
                : note.propertyTypes,
            attachmentIds:
              patch.attachmentIds !== undefined
                ? patch.attachmentIds
                : note.attachmentIds,
            revision: (note.revision ?? 1) + 1,
            deviceId: db.meta.deviceId,
            updatedAt: nowIso,
          };

          if (changedBody) {
            revisions.unshift({
              id: generateUlid(),
              noteId: note.id,
              title: updatedNote.title,
              content: updatedNote.content,
              properties: updatedNote.properties,
              createdAt: nowIso,
            });
          }

          return updatedNote;
        });
        return { ...db, notes, revisions: revisions.slice(0, 300) };
      });
      if (!updatedNote) throw new Error('Note not found.');
      return updatedNote;
    },
    toggleTaskAtLine(
      noteId: string,
      lineIndex: number,
      checked: boolean,
    ): NoteRecord {
      const note = notesRepo.getById(noteId);
      if (!note) throw new Error('Note not found.');
      return notesRepo.update(noteId, {
        content: toggleTaskLineInContent(note.content, lineIndex, checked),
      });
    },
    updateTaskMetadataAtLine(
      noteId: string,
      lineIndex: number,
      patch: { dueDate?: string | null; priority?: TaskPriority },
    ): NoteRecord {
      const note = notesRepo.getById(noteId);
      if (!note) throw new Error('Note not found.');
      return notesRepo.update(noteId, {
        content: updateTaskMetadataInContent(note.content, lineIndex, patch),
      });
    },
    delete(id: string): void {
      rt.mutate((db, nowIso) => {
        const target = db.notes.find((n) => n.id === id && !n.deletedAt);
        return {
          ...db,
          notes: db.notes.map((n) =>
            n.id === id
              ? {
                  ...n,
                  deletedAt: nowIso,
                  revision: (n.revision ?? 1) + 1,
                  updatedAt: nowIso,
                }
              : n,
          ),
          notifications: target
            ? rt.pushNotification(
                db,
                'Note deleted',
                `Deleted "${target.title}".`,
                nowIso,
              )
            : db.notifications,
        };
      });
    },
  };

  const revisionsRepo = {
    listForNote(noteId: string): NoteRevisionRecord[] {
      return (rt.read().revisions ?? [])
        .filter((r) => r.noteId === noteId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    restore(revisionId: string): NoteRecord {
      const rev = (rt.read().revisions ?? []).find((r) => r.id === revisionId);
      if (!rev) throw new Error('Revision not found.');
      return notesRepo.update(rev.noteId, {
        title: rev.title,
        content: rev.content,
        properties: rev.properties,
      });
    },
  };

  return { notesRepo, revisionsRepo };
}

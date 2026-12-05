import type {
  AttachmentRecord,
  ChatMessageRecord,
  NotificationRecord,
  PodcastRecord,
} from '../../types/lax';
import { generateUlid } from '../../utils/ulid';
import type { RepoRuntime } from './types';

export interface CreatePodcastInput {
  title: string;
  sourceNoteIds: string[];
  script: string;
}

export interface CreateChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
  relatedNoteId?: string | null;
  citedNoteIds?: string[];
  actionsLog?: Array<{ tool: string; summary: string }>;
}

export interface CreateAttachmentInput {
  id?: string;
  name: string;
  mimeType: string;
  size: number;
  dataBase64: string;
  extractedText?: string;
}

export function createAttachmentsRepo(rt: RepoRuntime) {
  const canPersistSeparateAttachment = () =>
    Boolean(
      rt.adapter?.saveAttachment && !rt.read().profile.vaultSecurity?.encryptAtRest,
    );

  return {
    list(): AttachmentRecord[] {
      return [...(rt.read().attachments ?? [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    },
    getById(id: string): AttachmentRecord | null {
      return (rt.read().attachments ?? []).find((a) => a.id === id) ?? null;
    },
    add(input: CreateAttachmentInput): AttachmentRecord {
      let created: AttachmentRecord | null = null;
      rt.mutate((db, nowIso) => {
        created = {
          id: input.id ?? generateUlid(),
          name: input.name,
          mimeType: input.mimeType,
          size: input.size,
          dataBase64: input.dataBase64,
          extractedText: input.extractedText ?? '',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return {
          ...db,
          attachments: [created, ...(db.attachments ?? [])],
        };
      });
      if (!created) throw new Error('Failed to save attachment.');
      // Never write unencrypted attachments to separate IDB store when E2EE at rest is active
      if (canPersistSeparateAttachment()) {
        const record = created;
        void rt.writeQueue.enqueue(() => rt.adapter!.saveAttachment!(record));
      }
      return created;
    },
    updateExtractedText(id: string, extractedText: string): void {
      let updatedAtt: AttachmentRecord | null = null;
      rt.mutate((db, nowIso) => ({
        ...db,
        attachments: (db.attachments ?? []).map((att) => {
          if (att.id !== id) return att;
          updatedAtt = { ...att, extractedText, updatedAt: nowIso };
          return updatedAtt;
        }),
      }));
      if (updatedAtt && canPersistSeparateAttachment()) {
        const record = updatedAtt;
        void rt.writeQueue.enqueue(() => rt.adapter!.saveAttachment!(record));
      }
    },
    delete(id: string): void {
      rt.mutate((db) => ({
        ...db,
        attachments: (db.attachments ?? []).filter((a) => a.id !== id),
      }));
      if (rt.adapter?.deleteAttachment) {
        void rt.writeQueue.enqueue(() => rt.adapter!.deleteAttachment!(id));
      }
    },
  };
}

export function createPodcastsRepo(rt: RepoRuntime) {
  return {
    list(): PodcastRecord[] {
      return [...rt.read().podcasts].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    },
    create(input: CreatePodcastInput): PodcastRecord {
      let created: PodcastRecord | null = null;
      rt.mutate((db, nowIso) => {
        created = {
          id: generateUlid(),
          title: input.title.trim() || 'Untitled Podcast',
          sourceNoteIds: input.sourceNoteIds,
          script: input.script,
          createdAt: nowIso,
        };
        return {
          ...db,
          podcasts: [created, ...db.podcasts],
          notifications: rt.pushNotification(
            db,
            'Podcast ready',
            `Compiled "${created.title}" from ${input.sourceNoteIds.length} note(s).`,
            nowIso,
          ),
        };
      });
      if (!created) throw new Error('Failed to create podcast.');
      return created;
    },
    delete(id: string): void {
      rt.mutate((db) => ({
        ...db,
        podcasts: db.podcasts.filter((p) => p.id !== id),
      }));
    },
  };
}

export function createChatRepo(rt: RepoRuntime) {
  return {
    list(): ChatMessageRecord[] {
      return [...rt.read().chatSessions];
    },
    append(input: CreateChatMessageInput): ChatMessageRecord {
      let created: ChatMessageRecord | null = null;
      rt.mutate((db, nowIso) => {
        created = {
          id: generateUlid(),
          role: input.role,
          content: input.content,
          relatedNoteId: input.relatedNoteId ?? null,
          citedNoteIds: input.citedNoteIds ?? [],
          ...(input.actionsLog && input.actionsLog.length > 0
            ? { actionsLog: input.actionsLog }
            : {}),
          createdAt: nowIso,
        };
        return {
          ...db,
          chatSessions: [...db.chatSessions, created],
        };
      });
      if (!created) throw new Error('Failed to append chat message.');
      return created;
    },
    clear(): void {
      rt.mutate((db) => ({
        ...db,
        chatSessions: [],
      }));
    },
  };
}

export function createNotificationsRepo(rt: RepoRuntime) {
  return {
    list(): NotificationRecord[] {
      return [...rt.read().notifications];
    },
    markAllRead(): void {
      rt.mutate((db) => ({
        ...db,
        notifications: db.notifications.map((n) => ({ ...n, read: true })),
      }));
    },
    clear(): void {
      rt.mutate((db) => ({
        ...db,
        notifications: [],
      }));
    },
  };
}

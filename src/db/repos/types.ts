import type { IVaultStorageAdapter } from '../../storage/adapter';
import type { WriteQueue } from '../../storage/writeQueue';
import type { LaxDatabase, NotificationRecord } from '../../types/lax';

export interface RepoRuntime {
  read: () => LaxDatabase;
  write: (nextDb: LaxDatabase) => LaxDatabase;
  mutate: (
    updater: (draft: LaxDatabase, nowIso: string) => LaxDatabase,
  ) => LaxDatabase;
  pushNotification: (
    db: LaxDatabase,
    title: string,
    body: string,
    nowIso: string,
  ) => NotificationRecord[];
  adapter: IVaultStorageAdapter | null;
  writeQueue: WriteQueue;
}

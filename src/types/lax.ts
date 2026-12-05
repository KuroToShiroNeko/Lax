export type NavTab = 'home' | 'chat' | 'ai' | 'notes' | 'discover';

export type AiProviderId = 'openai' | 'grok' | 'gemini' | 'custom';

export interface AiProviderConfig {
  provider: AiProviderId;
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface UserProfile {
  displayName: string;
  avatarDataUrl: string | null;
  aiProvider: AiProviderConfig | null;
}

export interface FolderRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface NoteRecord {
  id: string;
  title: string;
  content: string;
  category: string;
  folderId: string | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PodcastRecord {
  id: string;
  title: string;
  sourceNoteIds: string[];
  script: string;
  createdAt: string;
}

export interface ChatMessageRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  relatedNoteId?: string | null;
}

export interface NotificationRecord {
  id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface LaxDatabaseMeta {
  schemaVersion: 1;
  createdAt: string;
  updatedAt: string;
}

export interface LaxDatabase {
  meta: LaxDatabaseMeta;
  profile: UserProfile;
  folders: FolderRecord[];
  notes: NoteRecord[];
  podcasts: PodcastRecord[];
  chatSessions: ChatMessageRecord[];
  notifications: NotificationRecord[];
}

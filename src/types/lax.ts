export type NavTab =
  | 'home'
  | 'chat'
  | 'ai'
  | 'notes'
  | 'tasks'
  | 'database'
  | 'discover';

export type AiProviderId =
  | 'openai'
  | 'anthropic'
  | 'grok'
  | 'gemini'
  | 'ollama'
  | 'custom';

export interface AiProviderConfig {
  provider: AiProviderId;
  endpoint: string;
  apiKey: string;
  model: string;
}

export type ThemeMode = 'dark' | 'light' | 'system';
export type FontSizeOption = 'sm' | 'md' | 'lg';
export type FontFamilyOption = 'sans' | 'serif' | 'mono';
export type ReadingMeasureOption = 'comfortable' | 'wide';

export interface VaultSecurityConfig {
  enabled: boolean;
  salt: string;
  verifierHash: string;
  encryptAtRest: boolean;
}

export interface UserProfile {
  displayName: string;
  avatarDataUrl: string | null;
  aiProvider: AiProviderConfig | null;
  theme?: ThemeMode;
  fontSize?: FontSizeOption;
  fontFamily?: FontFamilyOption;
  readingMeasure?: ReadingMeasureOption;
  startupAnimation?: boolean;
  vaultSecurity?: VaultSecurityConfig | null;
}

export type NotePropertyType =
  | 'text'
  | 'select'
  | 'date'
  | 'url'
  | 'checkbox'
  | 'tags';

export type NotePropertyValue = string | boolean | string[];

export interface FolderRecord {
  id: string;
  name: string;
  revision?: number;
  deviceId?: string;
  deletedAt?: string | null;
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
  isDaily?: boolean;
  dailyDate?: string | null;
  properties?: Record<string, NotePropertyValue>;
  propertyTypes?: Record<string, NotePropertyType>;
  attachmentIds?: string[];
  revision?: number;
  deviceId?: string;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteRevisionRecord {
  id: string;
  noteId: string;
  title: string;
  content: string;
  properties?: Record<string, NotePropertyValue>;
  createdAt: string;
}

export interface AttachmentRecord {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataBase64: string;
  extractedText: string;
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
  citedNoteIds?: string[];
  actionsLog?: Array<{ tool: string; summary: string }>;
}

export interface NotificationRecord {
  id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface LaxDatabaseMeta {
  schemaVersion: 1 | 2;
  deviceId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LaxDatabase {
  meta: LaxDatabaseMeta;
  profile: UserProfile;
  folders: FolderRecord[];
  notes: NoteRecord[];
  revisions?: NoteRevisionRecord[];
  attachments?: AttachmentRecord[];
  podcasts: PodcastRecord[];
  chatSessions: ChatMessageRecord[];
  notifications: NotificationRecord[];
}

import type { AttachmentRecord } from '../types/lax';
import type { EncryptedEnvelope } from './crypto';

export interface IVaultStorageAdapter {
  readonly name: string;
  loadVault(): Promise<string | EncryptedEnvelope | null>;
  saveVault(payload: string | EncryptedEnvelope): Promise<void>;
  loadAttachments?(): Promise<AttachmentRecord[]>;
  saveAttachment?(attachment: AttachmentRecord): Promise<void>;
  deleteAttachment?(id: string): Promise<void>;
  clearAttachments?(): Promise<void>;
  clearAll?(): Promise<void>;
}

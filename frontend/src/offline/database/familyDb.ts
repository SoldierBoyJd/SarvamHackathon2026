import Dexie, { type Table } from 'dexie';
import type { ChatMessage, MemoryItem } from '@/types/domain';
import type { EntryView } from '@/services/apnaaApi';

export interface OutboundQueueRecord {
  id: string;
  conversationId: string;
  messageId: string;
  payload: ChatMessage;
  attempts: number;
  status: 'queued' | 'syncing' | 'failed';
  createdAt: number;
}

class FamilyDatabase extends Dexie {
  messages!: Table<ChatMessage, string>;
  outboundQueue!: Table<OutboundQueueRecord, string>;
  offlineMemories!: Table<MemoryItem, string>;
  encryptedMedia!: Table<{ key: string; memory: string; bytes: Blob }, string>;
  questionCopies!: Table<{ key: string; saved: number } & (
    { rows: EntryView[] } | { deviceKey: CryptoKey; iv: Uint8Array<ArrayBuffer>; sealed: ArrayBuffer }
  ), string>;

  constructor() {
    super('family_space_local_db');
    this.version(1).stores({
      messages: 'id, conversationId, createdAt, deliveryState',
      outboundQueue: 'id, conversationId, messageId, status, createdAt',
      offlineMemories: 'id, category, year, savedForOffline',
    });
    this.version(2).stores({ encryptedMedia: 'key, memory' });
    this.version(3).stores({ questionCopies: 'key' });
  }
}

export const familyDb = new FamilyDatabase();


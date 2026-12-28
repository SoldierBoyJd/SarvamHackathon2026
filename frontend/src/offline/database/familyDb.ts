import Dexie, { type Table } from 'dexie';
import type { ChatMessage, MemoryItem } from '@/types/domain';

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

  constructor() {
    super('family_space_local_db');
    this.version(1).stores({
      messages: 'id, conversationId, createdAt, deliveryState',
      outboundQueue: 'id, conversationId, messageId, status, createdAt',
      offlineMemories: 'id, category, year, savedForOffline',
    });
    this.version(2).stores({ encryptedMedia: 'key, memory' });
  }
}

export const familyDb = new FamilyDatabase();


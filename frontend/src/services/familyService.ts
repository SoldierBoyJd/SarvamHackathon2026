import { familyDb } from '@/offline/database/familyDb';
import {
  MOCK_ACTIVITIES,
  MOCK_CONVERSATIONS,
  MOCK_DEVICES,
  MOCK_MEMBERS,
  MOCK_MEMORIES,
  MOCK_MESSAGES,
  MOCK_TIME_CAPSULES,
  MOCK_TOGETHER_EVENTS,
} from './mockData';
import type {
  ChatMessage,
  Conversation,
  DeviceSession,
  FamilyActivity,
  FamilyMember,
  MemoryItem,
  TimeCapsulePreview,
  TogetherEvent,
} from '@/types/domain';

/**
 * Typed service layer that abstracts mock data and local Dexie persistence.
 * Designed so real REST/WebSocket/E2EE endpoints can replace these methods cleanly.
 */
export const familyService = {
  async getMembers(): Promise<FamilyMember[]> {
    return MOCK_MEMBERS;
  },

  async getConversations(): Promise<Conversation[]> {
    return MOCK_CONVERSATIONS;
  },

  async getMessages(conversationId: string): Promise<ChatMessage[]> {
    const localMessages = await familyDb.messages
      .where('conversationId')
      .equals(conversationId)
      .toArray();
    const base = MOCK_MESSAGES[conversationId] ?? [];
    // Merge base mock messages with any locally queued/sent messages
    const byId = new Map<string, ChatMessage>();
    for (const m of base) byId.set(m.id, m);
    for (const m of localMessages) byId.set(m.id, m);
    return Array.from(byId.values());
  },

  async saveLocalMessage(message: ChatMessage): Promise<void> {
    await familyDb.messages.put(message);
  },

  async getMemories(): Promise<MemoryItem[]> {
    const local = await familyDb.offlineMemories.toArray();
    const byId = new Map<string, MemoryItem>();
    for (const m of MOCK_MEMORIES) byId.set(m.id, m);
    for (const m of local) byId.set(m.id, m);
    return Array.from(byId.values());
  },

  async saveMemoryOffline(memory: MemoryItem): Promise<void> {
    await familyDb.offlineMemories.put(memory);
  },

  async getActivities(): Promise<FamilyActivity[]> {
    return MOCK_ACTIVITIES;
  },

  async getTogetherEvents(): Promise<TogetherEvent[]> {
    return MOCK_TOGETHER_EVENTS;
  },

  async getTimeCapsules(): Promise<TimeCapsulePreview[]> {
    return MOCK_TIME_CAPSULES;
  },

  async getDeviceSessions(): Promise<DeviceSession[]> {
    return MOCK_DEVICES;
  },
};


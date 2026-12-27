import { e2eeAdapter } from '@/crypto/e2eeAdapter';
import { familyDb } from '@/offline/database/familyDb';
import { apnaaApi, ensureLiveContext, isLiveSession } from './apnaaApi';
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
  ActivityKind,
  ChatMessage,
  Conversation,
  DeviceSession,
  FamilyActivity,
  FamilyMember,
  MemoryItem,
  TimeCapsulePreview,
  TogetherEvent,
} from '@/types/domain';

const COLORS = ['#a25a2b', '#4d7a64', '#5b6891', '#8a5a78', '#b07b3b'];

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'FM';
  return parts.slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
}

/**
 * Typed service layer: routes live authenticated sessions to the FastAPI backend
 * with WebCrypto E2EE, and restricts mock data strictly to Demo preview mode.
 */
export const familyService = {
  async getMembers(): Promise<FamilyMember[]> {
    if (!isLiveSession()) return MOCK_MEMBERS;
    const ctx = await ensureLiveContext();
    const members = await apnaaApi.members(ctx.familyId);
    return members.map((m, idx) => {
      const displayName = m.name || (m.id === ctx.userId ? ctx.userName || 'You' : 'Family Member');
      return {
        id: m.id,
        name: displayName,
        preferredName: displayName.split(' ')[0] || displayName,
        relationshipLabel: m.role === 'owner' ? 'Family Owner' : m.role === 'administrator' ? 'Administrator' : 'Family Member',
        role: m.role === 'owner' || m.role === 'administrator' ? 'guardian' : 'member',
        city: 'Private Home',
        country: '',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        initials: initialsOf(displayName),
        accentColor: COLORS[idx % COLORS.length]!,
        languages: ['English'],
        bio: 'Verified family member',
        lastActiveLabel: m.id === ctx.userId ? 'Active now' : 'Synced',
        isOnline: m.id === ctx.userId,
        verifiedDeviceCount: 1,
      };
    });
  },

  async getConversations(): Promise<Conversation[]> {
    if (!isLiveSession()) return MOCK_CONVERSATIONS;
    const ctx = await ensureLiveContext();
    const chats = await apnaaApi.conversations(ctx.familyId);
    return chats.map((c) => ({
      id: c.id,
      title: c.kind === 'direct' ? 'Direct Chat' : c.kind === 'circle' ? 'Family Circle' : 'Family Group',
      kind: c.kind,
      participantIds: c.participant_ids,
      unreadCount: 0,
      pinned: false,
      encrypted: true,
      lastMessagePreview: 'End-to-end encrypted',
      lastMessageAt: 'Synced',
      lastMessageState: 'delivered',
    }));
  },

  async getMessages(conversationId: string): Promise<ChatMessage[]> {
    if (!isLiveSession()) {
      const localMessages = await familyDb.messages
        .where('conversationId')
        .equals(conversationId)
        .toArray();
      const base = MOCK_MESSAGES[conversationId] ?? [];
      const byId = new Map<string, ChatMessage>();
      for (const m of base) byId.set(m.id, m);
      for (const m of localMessages) byId.set(m.id, m);
      return Array.from(byId.values());
    }
    const ctx = await ensureLiveContext();
    const page = await apnaaApi.getMessages(conversationId);
    return Promise.all(
      page.items.map(async (item) => {
        const plain = await e2eeAdapter.decryptPayloadFromStorage(item.ciphertext);
        let text = plain;
        let senderName = item.sender_id === ctx.userId ? ctx.userName || 'You' : 'Family Member';
        try {
          const parsed = JSON.parse(plain) as { text?: string; senderName?: string };
          if (typeof parsed.text === 'string') text = parsed.text;
          if (typeof parsed.senderName === 'string') senderName = parsed.senderName;
        } catch { /* plain text payload */ }
        return {
          id: item.id,
          conversationId: item.conversation_id,
          senderId: item.sender_id,
          senderName,
          text,
          createdAt: new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          deliveryState: 'delivered',
          encrypted: true,
          reactions: [],
        };
      }),
    );
  },

  async sendLiveMessage(conversationId: string, text: string): Promise<ChatMessage> {
    const ctx = await ensureLiveContext();
    const senderName = ctx.userName || 'You';
    const ciphertext = await e2eeAdapter.encryptPayloadForStorage(
      JSON.stringify({ text, senderName }),
    );
    const ack = await apnaaApi.sendMessage(conversationId, {
      operation_id: crypto.randomUUID(),
      operation_type: 'message.send',
      device_id: ctx.deviceId,
      resource_id: conversationId,
      schema_version: 1,
      client_timestamp: new Date().toISOString(),
      payload: { protocol: 'mls10', ciphertext },
    });
    return {
      id: ack.id,
      conversationId: ack.conversation_id,
      senderId: ack.sender_id,
      senderName,
      text,
      createdAt: new Date(ack.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      deliveryState: 'delivered',
      encrypted: true,
      reactions: [],
    };
  },

  async saveLocalMessage(message: ChatMessage): Promise<void> {
    if (!isLiveSession()) {
      await familyDb.messages.put(message);
    }
  },

  async getMemories(): Promise<MemoryItem[]> {
    if (!isLiveSession()) {
      const local = await familyDb.offlineMemories.toArray();
      const byId = new Map<string, MemoryItem>();
      for (const m of MOCK_MEMORIES) byId.set(m.id, m);
      for (const m of local) byId.set(m.id, m);
      return Array.from(byId.values());
    }
    const ctx = await ensureLiveContext();
    const entries = await apnaaApi.entries(ctx.familyId, 'memories');
    return Promise.all(
      entries.map(async (e) => {
        const plain = await e2eeAdapter.decryptPayloadFromStorage(e.ciphertext);
        let title = 'Family Memory';
        let story = plain;
        let location = 'Family Home';
        try {
          const parsed = JSON.parse(plain) as { title?: string; story?: string; location?: string };
          if (parsed.title) title = parsed.title;
          if (parsed.story) story = parsed.story;
          if (parsed.location) location = parsed.location;
        } catch { /* fallback */ }
        const year = Number(e.day.slice(0, 4)) || new Date().getFullYear();
        return {
          id: e.id,
          title,
          story,
          category: (e.kind as MemoryItem['category']) || 'everyday',
          dateLabel: e.day,
          year,
          location,
          authorId: e.author_id,
          authorName: e.author_id === ctx.userId ? ctx.userName || 'You' : 'Family Member',
          featuredMemberIds: [e.author_id],
          mediaType: 'single_photo',
          savedForOffline: false,
          reactionsCount: 0,
          notes: [],
        };
      }),
    );
  },

  async saveMemoryOffline(memory: MemoryItem): Promise<void> {
    if (!isLiveSession()) {
      await familyDb.offlineMemories.put(memory);
      return;
    }
    const ctx = await ensureLiveContext();
    const ciphertext = await e2eeAdapter.encryptPayloadForStorage(
      JSON.stringify({ title: memory.title, story: memory.story, location: memory.location }),
    );
    await apnaaApi.createEntry(ctx.familyId, 'memories', {
      kind: memory.category,
      day: new Date().toISOString().slice(0, 10),
      protocol: 'mls10',
      ciphertext,
    });
  },

  async getActivities(): Promise<FamilyActivity[]> {
    if (!isLiveSession()) return MOCK_ACTIVITIES;
    const ctx = await ensureLiveContext();
    const entries = await apnaaApi.entries(ctx.familyId, 'activities');
    return Promise.all(
      entries.map(async (e) => {
        const plain = await e2eeAdapter.decryptPayloadFromStorage(e.ciphertext);
        let title = 'Family Activity';
        let prompt = plain;
        try {
          const parsed = JSON.parse(plain) as { title?: string; prompt?: string };
          if (parsed.title) title = parsed.title;
          if (parsed.prompt) prompt = parsed.prompt;
        } catch { /* fallback */ }
        return {
          id: e.id,
          kind: (e.kind as ActivityKind) || 'daily_question',
          title,
          prompt,
          subtitle: e.completed_at ? 'Completed' : 'Open for family',
          dueLabel: e.day,
          participantIds: [e.author_id],
          responses: [],
          userParticipated: Boolean(e.completed_at),
        };
      }),
    );
  },

  async getTogetherEvents(): Promise<TogetherEvent[]> {
    if (!isLiveSession()) return MOCK_TOGETHER_EVENTS;
    const ctx = await ensureLiveContext();
    const entries = await apnaaApi.entries(ctx.familyId, 'events');
    return Promise.all(
      entries.map(async (e) => {
        const plain = await e2eeAdapter.decryptPayloadFromStorage(e.ciphertext);
        let title = 'Family Gathering';
        let notes = plain;
        try {
          const parsed = JSON.parse(plain) as { title?: string; note?: string; notes?: string };
          if (parsed.title) title = parsed.title;
          if (parsed.notes || parsed.note) notes = parsed.notes || parsed.note || plain;
        } catch { /* fallback */ }
        const diffDays = Math.max(
          0,
          Math.ceil((new Date(e.day).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
        );
        return {
          id: e.id,
          title,
          kind: (e.kind as TogetherEvent['kind']) || 'gathering',
          dateIso: e.day,
          dateLabel: e.day,
          daysAway: Number.isFinite(diffDays) ? diffDays : 0,
          locationOrMode: 'Family Home',
          notes,
          rsvpMemberIds: [e.author_id],
          userRsvped: e.author_id === ctx.userId,
        };
      }),
    );
  },

  async getTimeCapsules(): Promise<TimeCapsulePreview[]> {
    if (!isLiveSession()) return MOCK_TIME_CAPSULES;
    return [];
  },

  async getDeviceSessions(): Promise<DeviceSession[]> {
    if (!isLiveSession()) return MOCK_DEVICES;
    const ctx = await ensureLiveContext();
    const list = await apnaaApi.devices();
    return list.map((d) => ({
      id: d.id,
      deviceName: d.name,
      platform: d.platform,
      location: 'This browser',
      lastSeen: d.id === ctx.deviceId ? 'Active now' : 'Registered',
      isCurrent: d.id === ctx.deviceId,
      verified: true,
    }));
  },
};

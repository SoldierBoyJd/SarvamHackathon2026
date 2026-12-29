import { EncryptedQueue } from './encryptedQueue';
import { e2eeAdapter, syncFamilyKeys } from '@/crypto/e2eeAdapter';
import { familyDb } from '@/offline/database/familyDb';
import { cacheMemoryMedia, memoryKind, readFiles } from './memoryMedia';
import { type EntryView, type Section, apnaaApi, ensureLiveContext, isLiveSession } from './apnaaApi';
import {
  CURRENT_USER_ID,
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

export interface MessageHistory {
  thread: string;
  cursor: number;
  items: ChatMessage[];
}

const COLORS = ['#a25a2b', '#4d7a64', '#5b6891', '#8a5a78', '#b07b3b'];

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'FM';
  return parts.slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
}

export function daysUntil(date: string) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((Date.parse(date.slice(0, 10)) - today) / 86400000));
}

async function readResponses(section: Section, entry: EntryView) {
  if (entry.has_responses === false) return [];
  const rows = entry.responses ?? await apnaaApi.responses(section, entry.id);
  return Promise.all(rows.map(async row => {
    const plain = await e2eeAdapter.decryptPayloadFromStorage(row.ciphertext);
    let value: { name?: string; text?: string; photoUrl?: string; voiceUrl?: string; attending?: boolean } = {};
    try { value = JSON.parse(plain) ?? {}; } catch { /* Different device key */ }
    return {
      id: row.id, author: row.author_id, at: new Date(row.created_at).toLocaleString(),
      name: typeof value.name === 'string' ? value.name : 'Family member',
      locked: plain === row.ciphertext,
      text: typeof value.text === 'string' ? value.text : 'Encrypted answer',
      attending: value.attending,
      photoUrl: typeof value.photoUrl === 'string' && value.photoUrl.startsWith('data:image/jpeg;base64,') ? value.photoUrl : undefined,
      voiceUrl: typeof value.voiceUrl === 'string' && /^data:audio\/(webm|mp4|ogg);base64,/.test(value.voiceUrl) ? value.voiceUrl : undefined,
    };
  }));
}

export async function publishEntry(section: Section, kind: string, day: string, value: object) {
  const ctx = await ensureLiveContext();
  await syncFamilyKeys().catch(() => false);
  const ciphertext = await e2eeAdapter.encryptPayloadForStorage(JSON.stringify(value));
  return apnaaApi.createEntry(ctx.familyId, section, { kind, day, protocol: 'mls10', ciphertext });
}

export async function respond(section: Section, id: string, value: object) {
  const ctx = await ensureLiveContext();
  await syncFamilyKeys().catch(() => false);
  const ciphertext = await e2eeAdapter.encryptPayloadForStorage(JSON.stringify({ ...value, name: ctx.userName }));
  return apnaaApi.respond(section, id, ciphertext);
}

function offlineKey(userId: string, familyId: string, id: string) {
  return ['apnaa', 'offline', userId, familyId, id].join(':');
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
        familyRole: m.role,
        relationship: m.relationship,
        relationshipLabel: m.relationship || (m.role === 'owner' ? 'Family Owner' : m.role === 'administrator' ? 'Administrator' : 'Family Member'),
        role: m.role === 'owner' || m.role === 'administrator' ? 'guardian' : 'member',
        city: 'Private Home',
        country: '',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        initials: initialsOf(displayName),
        accentColor: COLORS[idx % COLORS.length]!,
        languages: ['English'],
        bio: 'Verified family member',
        // Live presence is supplied by FamilyGate, independently of this cached directory.
        lastActiveLabel: '',
        isOnline: false,
        verifiedDeviceCount: 1,
      };
    });
  },

  async getConversations(): Promise<Conversation[]> {
    if (!isLiveSession()) {
      const remaining = MOCK_MEMBERS.filter(member => member.id !== CURRENT_USER_ID &&
        !MOCK_CONVERSATIONS.some(c => c.kind === 'direct' && c.participantIds.includes(member.id)));
      return [...MOCK_CONVERSATIONS, ...remaining.map((member): Conversation => ({
        id: 'conv-' + member.id.slice(7), kind: 'direct', title: member.preferredName,
        participantIds: [CURRENT_USER_ID, member.id], encrypted: true, unreadCount: 0,
        lastMessageAt: '', lastMessagePreview: 'Start a conversation', lastMessageState: 'delivered',
      }))];
    }
    const ctx = await ensureLiveContext();
    const [chats, members] = await Promise.all([apnaaApi.conversations(ctx.familyId), apnaaApi.members(ctx.familyId)]);
    const names = new Map(members.map(m => [m.id, m.name]));
    return chats.map((c) => ({
      id: c.id,
      title: c.kind === 'direct' ? (names.get(c.participant_ids.find(id => id !== ctx.userId) ?? '') || 'Direct Chat') : c.kind === 'circle' ? 'Family Circle' : 'Family Group',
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
    return (await familyService.getMessageHistory(conversationId)).items;
  },

  async getMessageHistory(conversationId: string, previous?: MessageHistory,
    knownMembers?: Pick<FamilyMember, 'id' | 'name'>[]): Promise<MessageHistory> {
    if (!isLiveSession()) {
      const localMessages = await familyDb.messages
        .where('conversationId')
        .equals(conversationId)
        .toArray();
      const base = MOCK_MESSAGES[conversationId] ?? [];
      const byId = new Map<string, ChatMessage>();
      for (const m of base) byId.set(m.id, m);
      for (const m of localMessages) byId.set(m.id, m);
      return { thread: conversationId, cursor: 0, items: Array.from(byId.values()) };
    }
    const ctx = await ensureLiveContext();
    await syncFamilyKeys().catch(() => false);
    // Only reuse a complete, unlocked history for this exact conversation.
    const prior = previous?.thread === conversationId && previous.cursor > 0 ? previous : undefined;
    const page = await apnaaApi.getMessages(conversationId, prior?.cursor ?? 0, 50);
    if (!page.items.length) {
      return { thread: conversationId, cursor: page.cursor, items: prior?.items ?? [] };
    }
    const members = knownMembers ?? await apnaaApi.members(ctx.familyId).catch(() => []);
    const names = new Map(members.map(m => [m.id, m.name]));
    let batch = page;
    while (batch.items.length === 50) {
      const next = await apnaaApi.getMessages(conversationId, batch.cursor, 50);
      if (next.cursor <= batch.cursor) break;
      page.items.push(...next.items);
      batch = next;
    }
    let needsResync = false;
    const decode = async (items: typeof page.items) => Promise.all(
      items.map(async (item) => {
        const plain = await e2eeAdapter.decryptPayloadFromStorage(item.ciphertext);
        const locked = plain === item.ciphertext;
        if (locked) needsResync = true;
        let text = locked ? 'Waiting for encryption key from sender’s device' : plain;
        let attachments: ChatMessage['attachments'];
        let replyTo: ChatMessage['replyTo'];
        let senderName =
          names.get(item.sender_id) ||
          (item.sender_id === ctx.userId ? ctx.userName || 'You' : 'Family Member');
        if (!locked) {
          try {
            const parsed = JSON.parse(plain) as Partial<ChatMessage>;
            if (Array.isArray(parsed.attachments)) attachments = parsed.attachments.filter(att =>
              typeof att?.url === 'string' && /^data:(image\/jpeg|audio\/(webm|mp4|ogg));base64,/.test(att.url));
            if (typeof parsed.replyTo?.excerpt === 'string' && typeof parsed.replyTo.senderName === 'string') replyTo = parsed.replyTo;
            if (typeof parsed.text === 'string') text = parsed.text;
            if (typeof parsed.senderName === 'string') senderName = parsed.senderName;
          } catch { /* plain text payload */ }
        }
        return {
          id: item.id, operationId: item.operation_id, attachments, replyTo,
          conversationId: item.conversation_id,
          senderId: item.sender_id,
          senderName,
          text,
          createdAt: new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          deliveryState: 'delivered' as const,
          encrypted: true,
          reactions: [],
        };
      }),
    );
    let decoded = await decode(page.items);
    if (needsResync) {
      const learned = await syncFamilyKeys(true).catch(() => false);
      if (learned) {
        needsResync = false;
        decoded = await decode(page.items);
      }
    }
    return {
      thread: conversationId,
      cursor: needsResync ? 0 : batch.cursor,
      items: prior ? prior.items.concat(decoded) : decoded,
    };
  },

  async sendLiveMessage(message: ChatMessage, offline = false): Promise<ChatMessage> {
    const ctx = await ensureLiveContext();
    if (!offline) await syncFamilyKeys().catch(() => false);
    const { text, senderName, attachments, replyTo } = message;
    const ciphertext = await e2eeAdapter.encryptPayloadForStorage(JSON.stringify({ text, senderName, attachments, replyTo }));
    if (ciphertext.length > 90000) throw new Error('Message too large');
    const queue = new EncryptedQueue(ctx.userId, ctx.deviceId, ctx.familyId);
    try {
      await queue.enqueue(message.conversationId, { protocol: 'mls10', ciphertext }, message.id);
      if (offline) return { ...message, deliveryState: 'queued_offline' };
      const ack = await queue.deliver(message.id);
      if (!ack) throw new Error('No acknowledgement');
      return { ...message, id: ack.id, operationId: ack.operation_id, deliveryState: 'delivered' };
    } finally { queue.close(); }
  },

  async flushMessages() {
    const ctx = await ensureLiveContext();
    const queue = new EncryptedQueue(ctx.userId, ctx.deviceId, ctx.familyId);
    try { return await queue.flush(); }
    finally { queue.close(); }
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
    await syncFamilyKeys().catch(() => false);
    const entries = await apnaaApi.entries(ctx.familyId, 'memories').catch(error => {
      if (!(error instanceof TypeError)) throw error;
      const prefix = offlineKey(ctx.userId, ctx.familyId, '');
      const saved = Object.keys(localStorage).filter(k => k.startsWith(prefix));
      if (!saved.length) throw error;
      return undefined;
    });
    if (!entries) {
      const prefix = offlineKey(ctx.userId, ctx.familyId, '');
      return Promise.all(Object.keys(localStorage).filter(k => k.startsWith(prefix)).map(async k =>
        JSON.parse(await e2eeAdapter.decryptPayloadFromStorage(localStorage.getItem(k)!)) as MemoryItem));
    }
    return Promise.all(
      entries.map(async (e) => {
        const plain = await e2eeAdapter.decryptPayloadFromStorage(e.ciphertext);
        let title = 'Family Memory';
        let story = plain === e.ciphertext ? 'Unavailable on this device' : plain;
        let location = '';
        let files: NonNullable<MemoryItem['files']> = [];
        let people: string[] = [];
        let featuredMemberIds = [e.author_id];
        try {
          const parsed = JSON.parse(plain) as Partial<MemoryItem>;
          if (typeof parsed.title === 'string') title = parsed.title;
          if (typeof parsed.story === 'string') story = parsed.story;
          if (typeof parsed.location === 'string') location = parsed.location;
          if (Array.isArray(parsed.people)) people = parsed.people.filter(p => typeof p === 'string');
          if (Array.isArray(parsed.featuredMemberIds)) featuredMemberIds = parsed.featuredMemberIds.filter(p => typeof p === 'string');
          files = readFiles(parsed.files, e);
        } catch { /* fallback */ }
        const responses = await readResponses('memories', e);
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
          featuredMemberIds, people, files,
          version: plain === e.ciphertext ? undefined : e.version,
          mediaType: memoryKind(files),
          coverImageUrl: files[0]?.thumbnail,
          savedForOffline: !!localStorage.getItem(offlineKey(ctx.userId, ctx.familyId, e.id)),
          reactionsCount: responses.filter(r => r.text === '').length,
          notes: responses.filter(r => r.text).map(r => ({
            id: r.id, authorName: r.name, text: r.text, createdAt: r.at,
          })),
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
    const key = offlineKey(ctx.userId, ctx.familyId, memory.id);
    await cacheMemoryMedia(memory, key);
    if (!memory.savedForOffline) localStorage.removeItem(key);
    else localStorage.setItem(key, await e2eeAdapter.encryptPayloadForStorage(JSON.stringify(memory)));
  },

  async getActivities(family?: string): Promise<FamilyActivity[]> {
    if (family === 'demo' && !isLiveSession()) return MOCK_ACTIVITIES;
    const ctx = await ensureLiveContext();
    if (family && family !== ctx.familyId) throw new Error('Family changed.');
    await syncFamilyKeys().catch(() => false);
    const entries = await apnaaApi.entries(ctx.familyId, 'activities');
    return Promise.all(
      entries.map(async (e) => {
        const plain = await e2eeAdapter.decryptPayloadFromStorage(e.ciphertext);
        const replies = await readResponses('activities', e);
        let title = e.kind === 'daily_question' ? 'Family question' : 'Family activity';
        let prompt = plain === e.ciphertext ? '' : plain;
        try {
          const parsed = JSON.parse(plain) as { title?: string; prompt?: string };
          if (typeof parsed.title === 'string') title = parsed.title;
          if (typeof parsed.prompt === 'string') prompt = parsed.prompt;
        } catch { /* fallback */ }
        return {
          id: e.id,
          authorId: e.author_id, version: e.version, completed: !!e.completed_at,
          locked: !prompt.trim(),
          kind: (e.kind as ActivityKind) || 'daily_question',
          title,
          prompt,
          subtitle: e.completed_at ? 'Completed' : 'Open for family',
          dueLabel: e.day,
          participantIds: [e.author_id],
          responses: replies.map(r => ({
            id: r.id, memberId: r.author, memberName: r.name, relationshipLabel: r.author === ctx.userId ? 'You' : 'Family',
            answerText: r.text, locked: r.locked, createdAt: r.at, photoUrl: r.photoUrl, voiceUrl: r.voiceUrl,
          })),
          userParticipated: replies.some(r => r.author === ctx.userId),
        };
      }),
    );
  },

  async getTogetherEvents(): Promise<TogetherEvent[]> {
    if (!isLiveSession()) return MOCK_TOGETHER_EVENTS;
    const ctx = await ensureLiveContext();
    await syncFamilyKeys().catch(() => false);
    const entries = await apnaaApi.entries(ctx.familyId, 'events');
    return Promise.all(
      entries.map(async (e) => {
        const plain = await e2eeAdapter.decryptPayloadFromStorage(e.ciphertext);
        const attendance = new Set([e.author_id]);
        for (const reply of await readResponses('events', e)) {
          if (reply.attending === true) attendance.add(reply.author);
          if (reply.attending === false) attendance.delete(reply.author);
        }
        let locationOrMode = 'Family Home';
        let dateLabel = e.day;
        let startsAt: string | undefined, minutes: number | undefined;
        let title = 'Family Gathering';
        let notes = plain === e.ciphertext ? 'Unavailable on this device' : plain;
        try {
          const parsed = JSON.parse(plain) as { title?: string; note?: string; notes?: string; locationOrMode?: string; startsAt?: string; minutes?: number; dateLabel?: string };
          if (typeof parsed.locationOrMode === 'string') locationOrMode = parsed.locationOrMode;
          if (typeof parsed.dateLabel === 'string') dateLabel = parsed.dateLabel;
          if (typeof parsed.startsAt === 'string' && Number.isFinite(Date.parse(parsed.startsAt))) {
            startsAt = parsed.startsAt;
            dateLabel = new Date(startsAt).toLocaleString();
            if (typeof parsed.minutes === 'number' && [15,30,45,60,90,120,180].includes(parsed.minutes)) minutes = parsed.minutes;
          }
          if (typeof parsed.title === 'string') title = parsed.title;
          notes = parsed.notes || parsed.note || '';
        } catch { /* fallback */ }
        return {
          id: e.id,
          title,
          kind: (e.kind as TogetherEvent['kind']) || 'gathering',
          dateIso: e.day,
          dateLabel, startsAt, minutes,
          daysAway: daysUntil(startsAt ? new Date(startsAt).toLocaleDateString('sv-SE') : e.day),
          locationOrMode,
          notes,
          rsvpMemberIds: [...attendance],
          userRsvped: attendance.has(ctx.userId),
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
      location: d.id === ctx.deviceId ? 'This browser' : d.platform,
      lastSeen: d.id === ctx.deviceId ? 'Active now' : 'Registered',
      isCurrent: d.id === ctx.deviceId,
      verified: true,
    }));
  },
};

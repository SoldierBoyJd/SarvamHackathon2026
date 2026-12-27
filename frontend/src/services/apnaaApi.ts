import Dexie, { type Table } from 'dexie';
import { getOrCreateDevicePublicIdentity } from '@/crypto/e2eeAdapter';
import type { Conversation } from '@/types/domain';

// Live traffic has a separate database. The demo queue contains plaintext.
export interface Envelope {
  protocol: 'mls10';
  ciphertext: string;
}

export interface SendOperation {
  operation_id: string;
  operation_type: 'message.send';
  device_id: string;
  resource_id: string;
  schema_version: 1;
  client_timestamp: string;
  payload: Envelope;
}

export interface ServerMessage extends Envelope {
  id: string;
  operation_id: string;
  conversation_id: string;
  sender_id: string;
  device_id: string;
  created_at: string;
  sequence: number;
}

export interface Profile { id: string; name: string }
interface UploadGrant { id: string; url: string; headers: Record<string, string> }
interface UploadProgress { id: string; encrypted: Blob; parts: string[]; current?: string }
export interface Member extends Profile { role: 'owner' | 'administrator' | 'member' }
export interface Chat {
  id: string;
  family_id: string;
  kind: Conversation['kind'];
  participant_ids: string[];
  archived: boolean;
}
export interface DeviceRecord {
  id: string;
  user_id: string;
  name: string;
  platform: string;
  public_identity: string;
}
export interface EntryView {
  id: string;
  author_id: string;
  version: number;
  completed_at: string | null;
  kind: string;
  day: string;
  protocol: 'mls10';
  ciphertext: string;
  attachment_ids: string[];
}
export interface CallInfo {
  id: string;
  conversation_id: string;
  mode: 'voice' | 'video';
  caller: string;
  recipient: string;
  expires: string;
  state: string;
}

export interface TranslateResult {
  request_id: string;
  translated_text: string;
  source_language_code: string;
}

export interface SummarizeResult {
  request_id: string;
  summary: string;
}

export interface LiveContext {
  userId: string;
  userName: string;
  familyId: string;
  deviceId: string;
}

let liveActive = false;
let cachedContext: LiveContext | null = null;

export function setLiveSessionActive(active: boolean) {
  liveActive = active;
  if (!active) cachedContext = null;
}

export function isLiveSession() {
  return liveActive;
}

export class ApiError extends Error {
  constructor(public readonly status: number, code: string) { super(code); }
}

async function request<T>(
  path: string,
  body?: unknown,
  method: 'POST' | 'PATCH' | 'DELETE' = 'POST',
): Promise<T> {
  const response = await fetch('/api/v1/' + path, {
    credentials: 'include',
    ...(body === undefined && method === 'POST' ? {} : {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Apnaa': '1' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new ApiError(response.status, error?.error ?? 'request_failed');
  }
  return response.json();
}

export const apnaaApi = {
  exchange: (accessToken: string) => request<Profile>('auth/session/exchange', { access_token: accessToken }),
  me: () => request<Profile>('auth/me'),
  rename: (name: string) => request<Profile>('auth/me', { name }, 'PATCH'),
  logout: () => request<boolean>('auth/logout', {}),
  families: () => request<Profile[]>('families'),
  createFamily: (name: string) => request<Profile>('families', { name }),
  members: (id: string) => request<Member[]>('families/' + encodeURIComponent(id) + '/members'),
  conversations: (id: string) => request<Chat[]>('conversations?family_id=' + encodeURIComponent(id)),
  createConversation: (familyId: string, kind: Conversation['kind'], participantIds: string[]) =>
    request<Chat>('conversations', { family_id: familyId, kind, participant_ids: participantIds }),
  getMessages: (conversationId: string, cursor = 0, limit = 30) =>
    request<{ items: ServerMessage[]; cursor: number }>(
      `conversations/${encodeURIComponent(conversationId)}/messages?cursor=${cursor}&limit=${limit}`,
    ),
  sendMessage: (conversationId: string, op: SendOperation) =>
    request<ServerMessage>(`conversations/${encodeURIComponent(conversationId)}/messages`, op),
  devices: () => request<DeviceRecord[]>('devices'),
  register: (name: string, platform: string, publicIdentity: string) =>
    request<DeviceRecord>('devices/register', { name, platform, public_identity: publicIdentity }),
  revokeDevice: (deviceId: string) => request<boolean>(`devices/${encodeURIComponent(deviceId)}/revoke`, {}),
  entries: (familyId: string, section: 'memories' | 'activities' | 'events') =>
    request<EntryView[]>(`families/${encodeURIComponent(familyId)}/${section}`),
  createEntry: (
    familyId: string,
    section: 'memories' | 'activities' | 'events',
    body: { kind: string; day: string; protocol: 'mls10'; ciphertext: string; attachment_ids?: string[] },
  ) => request<EntryView>(`families/${encodeURIComponent(familyId)}/${section}`, body),
  completeActivity: (id: string) => request<boolean>(`activities/${encodeURIComponent(id)}/complete`, {}),
  startCall: (conversationId: string, mode: 'voice' | 'video') =>
    request<CallInfo>('calls', { conversation_id: conversationId, mode }),
  getCall: (callId: string) => request<CallInfo>(`calls/${encodeURIComponent(callId)}`),
  transitionCall: (callId: string, action: 'accept' | 'reject' | 'end') =>
    request<CallInfo>(`calls/${encodeURIComponent(callId)}/${action}`, {}),
  transcribe: (body: {
    operation_id: string;
    consent_id: string;
    share_with_sarvam: true;
    language: 'hi-IN' | 'en-IN' | 'gu-IN' | 'mr-IN' | 'ta-IN';
    pcm16: string;
  }) => request<{ request_id: string; transcript: string }>('ai/transcribe', body),
  translate: (body: {
    operation_id: string;
    consent_id: string;
    share_with_sarvam: true;
    model?: 'sarvam-translate:v1' | 'mayura:v1';
    source_language_code?: string;
    target_language_code: string;
    text: string;
  }) => request<TranslateResult>('ai/translate', body),
  summarize: (body: {
    operation_id: string;
    consent_id: string;
    share_with_sarvam: true;
    language?: string;
    text: string;
  }) => request<SummarizeResult>('ai/summarize', body),
};

export async function ensureLiveContext(): Promise<LiveContext> {
  if (cachedContext) return cachedContext;
  const profile = await apnaaApi.me();
  let families = await apnaaApi.families();
  if (!families.length) {
    families = [await apnaaApi.createFamily('Our Family')];
  }
  const publicIdentity = getOrCreateDevicePublicIdentity();
  const existingDevices = await apnaaApi.devices();
  let device = existingDevices.find(d => d.public_identity === publicIdentity) ?? existingDevices[0];
  if (!device) {
    device = await apnaaApi.register('Web Browser', navigator.platform || 'web', publicIdentity);
  }
  cachedContext = {
    userId: profile.id,
    userName: profile.name,
    familyId: families[0].id,
    deviceId: device.id,
  };
  return cachedContext;
}

export class EncryptedQueue extends Dexie {
  private pending!: Table<SendOperation, string>;
  private inbox!: Table<ServerMessage, string>;
  private progress!: Table<{ key: string; cursor: number }, string>;
  private uploads!: Table<UploadProgress, string>;

  constructor(userId: string, private readonly deviceId: string, private readonly familyId: string) {
    super(['apnaa', userId, deviceId, familyId].join(':'));
    this.version(1).stores({
      pending: 'operation_id,client_timestamp',
      inbox: 'id,conversation_id,sequence',
      progress: 'key',
      uploads: 'id',
    });
  }

  // Store only client-encrypted bytes. The private manifest must preserve part order.
  async queueMedia(encrypted: Blob) {
    if (encrypted.size < 32 || encrypted.size > 100 * 1024 * 1024) throw new Error('media_size');
    return this.uploads.add({ id: crypto.randomUUID(), encrypted, parts: [] });
  }

  async resumeMedia(id: string) {
    return navigator.locks.request('apnaa-upload-' + id, async () => {
      const upload = await this.uploads.get(id);
      if (!upload) throw new Error('unknown_upload');
      const count = Math.ceil(upload.encrypted.size / (5 * 1024 * 1024));
      const width = Math.ceil(upload.encrypted.size / count);
      while (upload.parts.length < count) {
        const start = width * upload.parts.length;
        const part = upload.encrypted.slice(start, start + width, 'application/octet-stream');
        let grant: UploadGrant | undefined;
        if (upload.current) {
          try {
            await request<boolean>('media/' + upload.current + '/finalize', {});
          } catch (error) {
            if (!(error instanceof ApiError) || error.message !== 'incomplete') throw error;
            grant = await request<UploadGrant>('media/' + upload.current + '/retry', {});
          }
        } else {
          grant = await request<UploadGrant>('media/upload-session', {
            family_id: this.familyId, size: part.size,
          });
          upload.current = grant.id;
          await this.uploads.put(upload);
        }
        if (grant) {
          const result = await fetch(grant.url, {
            method: 'PUT', headers: grant.headers, body: part, credentials: 'omit',
            redirect: 'error', referrerPolicy: 'no-referrer',
          });
          if (!result.ok && result.status !== 412) throw new Error('upload_failed');
          await request<boolean>('media/' + grant.id + '/finalize', {});
        }
        upload.parts.push(upload.current);
        delete upload.current;
        await this.uploads.put(upload);
      }
      return upload.parts;
    });
  }

  // Invoke after the encrypted manifest has its own durable server acknowledgement.
  async confirmMedia(id: string) { await this.uploads.delete(id); }

  async enqueue(conversationId: string, envelope: Envelope) {
    return this.pending.add({
      operation_id: crypto.randomUUID(), operation_type: 'message.send', schema_version: 1,
      resource_id: conversationId, device_id: this.deviceId, client_timestamp: new Date().toISOString(),
      payload: { ciphertext: envelope.ciphertext, protocol: envelope.protocol },
    });
  }

  async flush() {
    for (const op of await this.pending.orderBy('client_timestamp').limit(30).toArray()) {
      const ack = await request<ServerMessage>('sync/push', op);
      if (ack.operation_id !== op.operation_id || ack.device_id !== this.deviceId ||
          ack.conversation_id !== op.resource_id) throw new Error('ack_mismatch');
      await this.transaction('rw', this.inbox, this.pending, async () => {
        await this.inbox.put(ack);
        await this.pending.delete(op.operation_id);
      });
    }
  }

  async pullPage() {
    const cursor = (await this.progress.get('messages'))?.cursor ?? 0;
    const query = new URLSearchParams({ family_id: this.familyId, cursor: String(cursor) });
    const page = await request<{ items: ServerMessage[]; cursor: number }>('sync/pull?' + query);
    await this.transaction('rw', this.inbox, this.progress, async () => {
      await this.inbox.bulkPut(page.items);
      const current = (await this.progress.get('messages'))?.cursor ?? 0;
      await this.progress.put({ key: 'messages', cursor: Math.max(current, page.cursor) });
    });
    return page.items;
  }
}

import Dexie, { type Table } from 'dexie';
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
export interface Account extends Profile {
  username: string | null; discoverable: boolean; by_email: boolean; email_ready: boolean;
}
export interface Pass { id: string; reusable: boolean; expires: string; code: string; token: string }
export interface Preview { id: string; family_name: string; inviter: string; proof: string; expires: string }
export interface RequestStatus {
  id: string; state: 'pending' | 'approved' | 'declined' | 'closed'; family_id: string | null; family_name: string;
}
interface Sent { id: string; expires: string; created: string }
interface Management {
  requests: { id: string; name: string; username: string | null; relationship: string }[];
  links: (Sent & { reusable: boolean })[];
  direct: Sent[];
}
interface UploadGrant { id: string; url: string; headers: Record<string, string> }
interface UploadProgress { id: string; encrypted: Blob; parts: string[]; current?: string }
export interface Member extends Profile { relationship?: string | null; role: 'owner' | 'administrator' | 'member' }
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
export interface KeyExchangeState {
  devices: Array<{ id: string; user_id: string; enc_public_key: string }>;
  boxes: Array<{
    key_id: string;
    sender_device_id: string;
    sender_pub_jwk: string;
    wrapped_key: string;
  }>;
  existing: Array<{ device_id: string; key_id: string }>;
}
export type Section = 'events' | 'activities' | 'memories';
export type EntryResponse = { id: string; author_id: string; created_at: string; ciphertext: string };
export interface EntryView {
  has_responses?: boolean;
  responses?: EntryResponse[];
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
  created: string;
  ice_servers?: RTCIceServer[];
  people: { id: string; name: string; state: string }[];
  id: string;
  conversation_id: string;
  mode: 'voice' | 'video';
  caller: string;
  recipient: string;
  expires: string;
  state: string;
}
export interface InvitationRecord {
  id: string;
  family_id: string;
  recipient: string;
  state: string;
  expires: string;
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
let selection: { user: Profile; familyId: string } | null = null;
let pendingContext: Promise<LiveContext> | undefined;
const memberLoads = new Map<string, Promise<Member[]>>();

export function selectFamily(user: Profile, familyId: string | null) {
  selection = familyId ? { user, familyId } : null;
  memberLoads.clear();
  pendingContext = undefined;
}

async function allPages<T>(path: string) {
  const items: T[] = [];
  for (; ;) {
    const page = await request<T[]>(path + (path.includes('?') ? '&' : '?') + 'limit=50&offset=' + items.length);
    items.push(...page);
    if (page.length < 50) return items;
  }
}

export function setLiveSessionActive(active: boolean) {
  liveActive = active;
  if (!active) { selection = null; pendingContext = undefined; }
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
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch('/api/v1/' + path, {
    signal,
    credentials: 'include',
    keepalive: path.startsWith('calls/') && (path.endsWith('/end') || path.endsWith('/reject')),
    ...(body === undefined && method === 'POST' ? {} : {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Apnaa': '1' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  });
  if (!response.ok) {
    if (response.status === 401 && liveActive && !path.startsWith('auth/') && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('apnaa:expired'));
    }
    const error = await response.json().catch(() => null);
    throw new ApiError(response.status, error?.error ?? 'request_failed');
  }
  return response.json();
}

export const apnaaApi = {
  pushStatus: () => request<{ public_key: string | null; subscribed: boolean }>('push/status'),
  subscribe: (endpoint: string, keys: Record<string, string>) =>
    request<boolean>('push/subscribe', { endpoint, keys }),
  unsubscribe: () => request<boolean>('push/unsubscribe', {}),
  exchange: (accessToken: string, username?: string, discoverable = false) =>
    request<Account>('auth/session/exchange', {
      access_token: accessToken, username, discoverable,
      publishable_key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
    }),
  me: () => request<Account>('auth/me'),
  identity: (username: string, discoverable: boolean, by_email: boolean) =>
    request<Account>('sharing/identity', { username, discoverable, by_email }, 'PATCH'),
  cancelEmail: (id: string, address: string) => request<boolean>('sharing/homes/' + id + '/cancel-email', { address }),
  invite: (id: string, address: string) => request<boolean>('sharing/homes/' + id + '/direct', { address }),
  issue: (id: string, reusable: boolean, replace?: string) => request<Pass>('sharing/homes/' + id + '/links', { reusable, replace }),
  preview: (secret: string) => request<Preview>('sharing/preview', { secret }),
  apply: (preview: Preview, relationship: string) =>
    request<{ id: string }>('sharing/links/' + preview.id + '/request', { proof: preview.proof, relationship }),
  requests: () => request<RequestStatus[]>('sharing/requests'),
  manage: (id: string) => request<Management>('sharing/homes/' + id + '/manage'),
  revoke: (id: string) => request<boolean>('sharing/links/' + id + '/revoke', {}),
  decide: (id: string, choice: 'approve' | 'decline') =>
    request<boolean>('sharing/requests/' + id + '/' + choice, {}),
  rename: (name: string) => request<Profile>('auth/me', { name }, 'PATCH'),
  logout: () => request<boolean>('auth/logout', {}),
  families: () => allPages<Profile>('families'),
  createFamily: (name: string) => request<Profile>('families', { name }),
  renameFamily: (id: string, name: string) =>
    request<Profile>('families/' + encodeURIComponent(id), { name }, 'PATCH'),
  deleteFamily: (id: string) => request<boolean>('families/' + encodeURIComponent(id), undefined, 'DELETE'),
  members: (id: string) => {
    const pending = memberLoads.get(id);
    if (pending) return pending;
    const job = allPages<Member>('families/' + encodeURIComponent(id) + '/members')
      .finally(() => { if (memberLoads.get(id) === job) memberLoads.delete(id); });
    memberLoads.set(id, job);
    return job;
  },
  setRelationship: (id: string, uid: string, relationship: string | null) =>
    request<boolean>(`families/${encodeURIComponent(id)}/members/${encodeURIComponent(uid)}`, { relationship }, 'PATCH'),
  removeMember: (id: string, uid: string) =>
    request<boolean>(`families/${encodeURIComponent(id)}/members/${encodeURIComponent(uid)}`, undefined, 'DELETE'),
  invitations: () => allPages<InvitationRecord & { family_name?: string }>('invitations'),
  decideInvitation: (invitationId: string, decision: 'accept' | 'reject' | 'revoke') =>
    request<InvitationRecord>(`invitations/${encodeURIComponent(invitationId)}/${decision}`, {}),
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
  currentDevice: () => request<DeviceRecord | null>('devices/current'),
  register: (name: string, platform: string, publicIdentity: string) =>
    request<DeviceRecord>('devices/register', { name, platform, public_identity: publicIdentity }),
  revokeDevice: (deviceId: string) => request<boolean>(`devices/${encodeURIComponent(deviceId)}/revoke`, {}),
  publishEncKey: (deviceId: string, enc_public_key: string) =>
    request<boolean>(`devices/${encodeURIComponent(deviceId)}/encryption-key`, { enc_public_key }),
  keyExchange: (familyId: string) =>
    request<KeyExchangeState>(`families/${encodeURIComponent(familyId)}/key-exchange`),
  uploadKeyBoxes: (
    familyId: string,
    boxes: Array<{
      device_id: string;
      key_id: string;
      sender_pub_jwk: string;
      wrapped_key: string;
    }>,
  ) => request<number>(`families/${encodeURIComponent(familyId)}/key-boxes`, { boxes }),
  async entries(familyId: string, section: Section) {
    const path = `families/${encodeURIComponent(familyId)}/${section}?limit=50`;
    const items: EntryView[] = [];
    for (; ;) {
      const last = items.at(-1);
      const page = await request<EntryView[]>(path + (last ? '&before=' + encodeURIComponent(last.id) : ''));
      const answered = page.filter(item => item.has_responses);
      if (answered.length > 1) {
        const ids = new URLSearchParams();
        const byId = new Map<string, EntryResponse[]>();
        for (const item of answered) {
          ids.append('entry_ids', item.id);
          item.responses = [];
          byId.set(item.id, item.responses);
        }
        const replies = await allPages<EntryResponse & { entry_id: string }>(
          `families/${encodeURIComponent(familyId)}/${section}/responses?${ids}`);
        for (const reply of replies) byId.get(reply.entry_id)?.push(reply);
      }
      items.push(...page);
      if (page.length < 50) return items;
    }
  },
  createEntry: (
    familyId: string,
    section: 'memories' | 'activities' | 'events',
    body: { kind: string; day: string; protocol: 'mls10'; ciphertext: string; attachment_ids?: string[] },
  ) => request<EntryView>(`families/${encodeURIComponent(familyId)}/${section}`, body),
  editMemory: (id: string, body: Envelope & {version: number; kind: string; day: string; attachment_ids: string[]}) =>
    request<EntryView>('memories/' + encodeURIComponent(id), body, 'PATCH'),
  downloadMedia: (id: string) => request<UploadGrant>('media/' + encodeURIComponent(id) + '/download-authorisation', {}),
  respond: (section: Section, id: string, ciphertext: string) =>
    request<string>(section + '/' + encodeURIComponent(id) + '/responses', { protocol: 'mls10', ciphertext }),
  responses: (section: Section, id: string) =>
    allPages<EntryResponse>(
      section + '/' + encodeURIComponent(id) + '/responses'),
  completeActivity: (id: string) => request<boolean>(`activities/${encodeURIComponent(id)}/complete`, {}),
  callIce: async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      return await request<RTCIceServer[]>('calls/ice', undefined, 'POST', controller.signal);
    } finally {
      clearTimeout(timer);
    }
  },
  startCall: (conversationId: string, mode: 'voice' | 'video') =>
    request<CallInfo>('calls?include_ice=false', { conversation_id: conversationId, mode }),
  ringing: () => request<CallInfo | null>('calls/live'),
  callHistory: (family: string) => request<CallInfo[]>('calls/history?family_id=' + encodeURIComponent(family)),
  getCall: (callId: string, signal?: AbortSignal) =>
    request<CallInfo>(`calls/${encodeURIComponent(callId)}?include_ice=false`, undefined, 'POST', signal),
  transitionCall: (callId: string, action: 'accept' | 'reject' | 'end') =>
    request<CallInfo>(`calls/${encodeURIComponent(callId)}/${action}${action === 'accept' ? '?include_ice=false' : ''}`, {}),
  translateVoice: (body: {
    operation_id: string; consent_id: string; share_with_sarvam: true;
    target: string; spoken: boolean; pcm16: string;
  }, signal: AbortSignal) =>
    request<{ text: string; audio: string | null }>('ai/voice-translation', body, 'POST', signal),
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
  const current = selection;
  if (!liveActive || !current) throw new Error('Choose a family first.');
  // Share device lookup between concurrent room queries, scoped to this selection.
  pendingContext ??= prepareContext(current).catch(error => {
    if (current === selection) pendingContext = undefined;
    throw error;
  });
  return pendingContext;
}

async function prepareContext(current: NonNullable<typeof selection>): Promise<LiveContext> {
  const { user: profile, familyId } = current;
  let device = await apnaaApi.currentDevice();
  if (!device) {
    const identity = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    try {
      device = await apnaaApi.register('Web Browser', navigator.platform || 'web', identity);
    } catch (error) {
      // A second tab may have bound this session concurrently.
      if (!(error instanceof ApiError && error.status === 409)) throw error;
      device = await apnaaApi.currentDevice();
      if (!device) throw error;
    }
  }
  if (device.user_id !== profile.id) throw new Error('Account changed. Reload Apnaa.');
  if (current !== selection) throw new Error('Family changed.');
  return {
    userId: profile.id,
    userName: profile.name,
    familyId,
    deviceId: device.id,
  };
}

export async function directChat(target: string) {
  const { userId, familyId } = await ensureLiveContext();
  if (!target || target === userId) throw new Error('Select another family member.');
  const chats = await apnaaApi.conversations(familyId);
  return chats.find(c => c.kind === 'direct' && !c.archived && c.participant_ids.includes(target)
    && c.participant_ids.includes(userId)) ?? apnaaApi.createConversation(familyId, 'direct', [userId, target]);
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
    const resume = async () => {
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
    };
    return navigator.locks ? navigator.locks.request('apnaa-upload-' + id, resume) : resume();
  }

  // Invoke after the encrypted manifest has its own durable server acknowledgement.
  async confirmMedia(id: string) { await this.uploads.delete(id); }

  async enqueue(conversationId: string, envelope: Envelope, id: string = crypto.randomUUID()) {
    return this.transaction('rw', this.pending, async () => {
      if (!await this.pending.get(id)) await this.pending.add({
        operation_id: id, operation_type: 'message.send', schema_version: 1,
        resource_id: conversationId, device_id: this.deviceId, client_timestamp: new Date().toISOString(),
        payload: envelope,
      });
      return id;
    });
  }

  async deliver(id: string) {
    const op = await this.pending.get(id);
    if (!op) return;
    const ack = await apnaaApi.sendMessage(op.resource_id, op);
    if (ack.operation_id !== op.operation_id || ack.device_id !== this.deviceId ||
      ack.conversation_id !== op.resource_id) throw new Error('ack_mismatch');
    await this.transaction('rw', this.inbox, this.pending, async () => {
      await this.inbox.put(ack);
      await this.pending.delete(op.operation_id);
    });
    return ack;
  }

  async flush() {
    const items = await this.pending.orderBy('client_timestamp').toArray();
    for (const op of items) await this.deliver(op.operation_id);
    return items.length;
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

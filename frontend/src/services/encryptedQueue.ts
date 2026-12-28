import Dexie, { type Table } from 'dexie';
import { ApiError, apnaaApi, request, type Envelope, type SendOperation, type ServerMessage, type UploadGrant } from './apnaaApi';

interface UploadProgress { id: string; encrypted: Blob; parts: string[]; current?: string }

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

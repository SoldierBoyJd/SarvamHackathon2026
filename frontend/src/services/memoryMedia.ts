import { EncryptedQueue } from './encryptedQueue';
import { e2eeAdapter, syncFamilyKeys } from '@/crypto/e2eeAdapter';
import { familyDb } from '@/offline/database/familyDb';
import type { MemoryFile, MemoryItem } from '@/types/domain';
import { apnaaApi, ensureLiveContext, type EntryView } from './apnaaApi';

export const MAX_FILES = 8;
export const MAX_BYTES = 25 * 1024 * 1024;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (data: string) => Uint8Array.from(atob(data), c => c.charCodeAt(0));

export function fileKind(type: string) {
  if (/^image\/(jpeg|png|webp)$/.test(type)) return 'photo';
  if (/^audio\/(mpeg|mp4|webm|ogg|wav|x-wav|aac|flac|x-m4a)$/.test(type)) return 'audio';
  if (/^video\/(mp4|webm|quicktime|ogg)$/.test(type)) return 'video';
  return 'file';
}

export function memoryKind(files: MemoryFile[]): MemoryItem['mediaType'] {
  if (!files.length) return 'story';
  const kind = fileKind(files[0].type);
  if (kind === 'photo') return files.length > 1 ? 'photo_essay' : 'single_photo';
  return kind === 'audio' ? 'voice_story' : kind;
}

// Only request objects that the backend linked to this entry. The encrypted
// manifest, rather than the order of database rows, determines playback order.
export function readFiles(value: unknown, entry: EntryView): MemoryFile[] {
  if (!Array.isArray(value) || value.length > MAX_FILES) return [];
  const linked = new Set(entry.attachment_ids);
  return value.flatMap(file => {
    if (!file || typeof file.name !== 'string' || typeof file.type !== 'string' ||
        typeof file.id !== 'string' || !uuid.test(file.id) || !Number.isInteger(file.size) ||
        file.size < 1 || file.size > MAX_BYTES) return [];
    const remote = file.remote;
    if (!remote || typeof remote.key !== 'string' || typeof remote.iv !== 'string' ||
        !Array.isArray(remote.parts) || remote.parts.length < 1 || remote.parts.length > 6 ||
        !remote.parts.every((id: string) => linked.has(id) && uuid.test(id))) return [];
    return [{
      id: file.id, type: file.type, size: file.size, name: file.name, remote,
      caption: typeof file.caption === 'string' ? file.caption : undefined,
      thumbnail: typeof file.thumbnail === 'string' && file.thumbnail.startsWith('data:image/jpeg;base64,')
        ? file.thumbnail : undefined,
    }];
  });
}

async function encrypt(blob: Blob) {
  const key = await crypto.subtle.generateKey({name:'AES-GCM', length:256}, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  // Storage requires at least 32 bytes including the 16-byte authentication tag.
  const bytes = await blob.arrayBuffer();
  const content = blob.size < 16 ? new Uint8Array(16) : new Uint8Array(bytes);
  if (blob.size < 16) content.set(new Uint8Array(bytes));
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, content);
  return {
    bytes: new Blob([encrypted], {type:'application/octet-stream'}),
    key: encode(new Uint8Array(await crypto.subtle.exportKey('raw', key))),
    iv: encode(iv),
  };
}

type Pending = { id: string; key: string; iv: string; parts?: string[] };

// Keep completed uploads across retries, including when only the entry save failed.
export class MemoryUploads {
  private pending = new Map<string, Pending>();
  private queue?: EncryptedQueue;
  private closed = false;

  async save(item: MemoryItem, familyId: string, progress: (label: string) => void) {
    await syncFamilyKeys();
    const {ctx, files} = await this.prepare(item.files ?? [], item.authorId, familyId, progress);
    const {title, story, location, featuredMemberIds, people} = item;
    const ciphertext = await e2eeAdapter.encryptPayloadForStorage(
      JSON.stringify({title, story, location, featuredMemberIds, people, files}));
    if (ciphertext.length > 90000) throw new Error('story_size');
    const body = {
      kind: item.category, day: item.dateLabel, protocol: 'mls10' as const, ciphertext,
      attachment_ids: files.flatMap(f => f.remote!.parts),
    };
    const saved = item.version
      ? await apnaaApi.editMemory(item.id, {...body, version: item.version})
      : await apnaaApi.createEntry(ctx.familyId, 'memories', body);
    return {...item, files, id: saved.id, version: saved.version, coverImageUrl: files[0]?.thumbnail};
  }

  async prepare(drafts: MemoryFile[], user: string, familyId: string, progress: (label: string) => void) {
    const ctx = await ensureLiveContext();
    if (ctx.familyId !== familyId || ctx.userId !== user) throw new Error('context_changed');
    const queue = this.queue ??= new EncryptedQueue(ctx.userId, ctx.deviceId, familyId);
    const files: MemoryFile[] = [];
    for (const {blob, ...file} of drafts) {
      if (this.closed) throw new Error('closed');
      if (blob) {
        progress('Uploading ' + (files.length + 1) + ' of ' + drafts.length + '…');
        let pending = this.pending.get(file.id);
        if (!pending) {
          const encrypted = await encrypt(blob);
          const id = await queue.queueMedia(encrypted.bytes);
          pending = {id, key: encrypted.key, iv: encrypted.iv};
          this.pending.set(file.id, pending);
        }
        pending.parts ??= await queue.resumeMedia(pending.id);
        if (!pending.parts?.length) throw new Error('upload_failed');
        file.remote = {parts: pending.parts, key: pending.key, iv: pending.iv};
      }
      // Keep a single small cover inside the encrypted entry for the year shelf.
      if (files.length || fileKind(file.type) !== 'photo') delete file.thumbnail;
      files.push(file);
    }
    progress('Saving…');
    if (this.closed || await ensureLiveContext() !== ctx) throw new Error('context_changed');
    return {ctx, files};
  }

  async dispose() {
    this.closed = true;
    const queue = this.queue;
    if (!queue) return;
    try {
      await Promise.allSettled([...this.pending.values()].map(p => queue.confirmMedia(p.id)));
    } finally { queue.close(); }
  }
}

async function download(file: MemoryFile) {
  const chunks: Blob[] = [];
  const expected = Math.max(16, file.size) + 16;
  let size = 0;
  for (const part of file.remote!.parts) {
    const grant = await apnaaApi.downloadMedia(part);
    const response = await fetch(grant.url, {
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error('download_failed');
    const chunk = await response.blob();
    size += chunk.size;
    if (size > expected) throw new Error('invalid_size');
    chunks.push(chunk);
  }
  if (size !== expected) throw new Error('invalid_size');
  return new Blob(chunks);
}

export async function openFile(file: MemoryFile) {
  if (file.blob) return file.blob;
  const {key, iv, parts} = file.remote!;
  const stored = await familyDb.encryptedMedia.get(parts[0]);
  const bytes = stored?.bytes ?? await download(file);
  const secret = await crypto.subtle.importKey('raw', decode(key), 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:decode(iv)}, secret, await bytes.arrayBuffer());
  return new Blob([new Uint8Array(plain, 0, file.size)], {
    type: fileKind(file.type) === 'file' ? 'application/octet-stream' : file.type,
  });
}

export async function cacheMemoryMedia(item: MemoryItem, memory: string) {
  const table = familyDb.encryptedMedia;
  const files = item.savedForOffline ? item.files ?? [] : [];
  const rows: Array<{key: string; memory: string; bytes: Blob}> = [];
  for (const file of files) {
    if (!file.remote) continue;
    const key = file.remote.parts[0];
    const bytes = (await table.get(key))?.bytes ?? await download(file);
    rows.push({key, memory, bytes});
  }
  await familyDb.transaction('rw', table, async () => {
    await table.where('memory').equals(memory).delete();
    await table.bulkPut(rows);
  });
}

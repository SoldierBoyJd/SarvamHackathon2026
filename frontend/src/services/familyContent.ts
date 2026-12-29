import { e2eeAdapter, syncFamilyKeys } from '@/crypto/e2eeAdapter';
import type { EntryView, FamilyContent, Section } from './apnaaApi';

export function sharedContent(shared: Record<string, unknown>, ciphertext: string | null = null): FamilyContent {
  return {protocol:'family-v1', shared, ciphertext};
}

export async function privateContent(value: object, force = false): Promise<FamilyContent> {
  await syncFamilyKeys(force);
  return {protocol:'mls10', ciphertext:await e2eeAdapter.encryptPayloadForStorage(JSON.stringify(value))};
}

export async function encodePost(section: Section, value: object): Promise<FamilyContent> {
  const fields = value as Record<string, unknown>;
  if (section === 'activities') return sharedContent({title:fields.title, prompt:fields.prompt});
  if (section === 'events') {
    const {title, notes, locationOrMode, startsAt, minutes, dateLabel} = fields;
    return sharedContent({title, notes, locationOrMode, startsAt, minutes, dateLabel});
  }
  return privateContent(value);
}

export async function encodeReply(section: Section, value: object, name: string): Promise<FamilyContent> {
  const {text, photoUrl, voiceUrl, attending} = value as Record<string, unknown>;
  if (section === 'events') return sharedContent({attending, name});
  if (section !== 'activities') return privateContent({...value, name});
  const media = photoUrl || voiceUrl ? await privateContent({photoUrl, voiceUrl}, true) : undefined;
  return sharedContent({text, name, hasMedia:!!media}, media?.ciphertext);
}

export async function readPost(row: FamilyContent): Promise<string> {
  if (row.protocol === 'family-v1') return JSON.stringify(row.shared);
  return e2eeAdapter.decryptPayloadFromStorage(row.ciphertext);
}

export async function readReply(row: FamilyContent) {
  let data: Record<string, unknown> = {};
  let locked = false;
  if (row.ciphertext && (row.protocol !== 'family-v1' || row.shared.hasMedia)) {
    const plain = await e2eeAdapter.decryptPayloadFromStorage(row.ciphertext);
    locked = plain === row.ciphertext;
    if (!locked) {
      try { data = JSON.parse(plain) ?? {}; } catch { locked = true; }
    }
  }
  // Recovered answers retain the old envelope. Only use it for media.
  const value = row.protocol === 'family-v1' ? row.shared : data;
  return {
    name: typeof value.name === 'string' ? value.name : 'Family member',
    text: typeof value.text === 'string' ? value.text : undefined,
    attending: value.attending,
    locked: locked && row.protocol !== 'family-v1',
    mediaLocked: locked && row.protocol === 'family-v1' && value.hasMedia === true,
    photoUrl: typeof data.photoUrl === 'string' && data.photoUrl.startsWith('data:image/jpeg;base64,') ? data.photoUrl : undefined,
    voiceUrl: typeof data.voiceUrl === 'string' && /^data:audio\/(webm|mp4|ogg);base64,/.test(data.voiceUrl) ? data.voiceUrl : undefined,
  };
}

export function needsFamilyKeys(entries: EntryView[]) {
  return entries.some(row => row.protocol !== 'family-v1' || !!row.attachment_ids?.length ||
    row.responses?.some(reply => reply.protocol !== 'family-v1' || !!reply.shared.hasMedia));
}

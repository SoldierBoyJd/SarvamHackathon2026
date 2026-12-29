import Dexie from 'dexie';
import type { EntryView } from '@/services/apnaaApi';
import { familyDb } from './database/familyDb';
import { currentQuestions, questionKey } from './questionScope';

// Shared content must stay encrypted on this device even when no family
// device keys exist. IndexedDB can retain a non-exportable Web Crypto key.
async function openCopy(key: string) {
  const copy = await familyDb.questionCopies.get(key);
  if (!copy) return;
  if ('rows' in copy) return copy; // Older snapshots contain only E2EE envelopes.
  const data = await crypto.subtle.decrypt({
    name:'AES-GCM', iv:copy.iv, additionalData:new TextEncoder().encode(key),
  }, copy.deviceKey, copy.sealed);
  return {key, saved:copy.saved, rows:JSON.parse(new TextDecoder().decode(data)) as EntryView[]};
}

async function sealCopy(key:string, rows:EntryView[]) {
  const deviceKey = await crypto.subtle.generateKey({name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({
    name:'AES-GCM', iv, additionalData:new TextEncoder().encode(key),
  }, deviceKey, new TextEncoder().encode(JSON.stringify(rows)));
  return {key, saved:Date.now(), deviceKey, iv, sealed};
}

function activeKey(user:string, family:string) {
  const scope = currentQuestions();
  if (scope?.user === user && scope.family === family) return questionKey(scope);
}

export async function savedQuestions(user: string, family: string) {
  const key = activeKey(user,family);
  if (!key) return;
  const copy = await openCopy(key);
  if (activeKey(user,family) === key) return copy;
}

export async function saveQuestions(user: string, family: string, rows: EntryView[]) {
  const key = activeKey(user,family);
  if (!key) return;
  const copy = await sealCopy(key,rows);
  if (activeKey(user,family) === key) await familyDb.questionCopies.put(copy);
}

export async function updateQuestions(user: string, family: string, change: (rows: EntryView[]) => void) {
  const key = activeKey(user,family);
  if (!key) return;
  const table = familyDb.questionCopies;
  await familyDb.transaction('rw', table, async () => {
    const copy = await Dexie.waitFor(openCopy(key));
    if (!copy) return;
    change(copy.rows);
    const sealed = await Dexie.waitFor(sealCopy(key,copy.rows));
    if (activeKey(user,family) === key) await table.put(sealed);
  }).catch(() => {}); // A storage failure must never retry a confirmed post.
}

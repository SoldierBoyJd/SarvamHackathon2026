/**
 * End-to-End Encryption (E2EE) Adapter using WebCrypto:
 * - Per-device ECDH P-256 keypair for wrapping/unwrapping family AES-256-GCM keys
 * - HKDF-SHA256 key derivation bound to familyId
 * - AES-256-GCM for messages, memories, private Roots records, media and legacy posts
 * Private keys and unwrapped symmetric keys never leave the client device.
 */
import { apnaaApi, ensureLiveContext, isLiveSession } from '@/services/apnaaApi';

export interface EncryptionStatusSummary {
  isEnabled: boolean;
  humanLabel: string;
  explanation: string;
  safetyPhrase: string;
}

const LEGACY_KEY_STORAGE = 'apnaa:e2ee:aes256';
const DEVICE_KEY_STORAGE = 'apnaa:device:identity';
const ECDH_STORAGE = 'apnaa:e2ee:ecdh:p256';
const FAMILY_KEYS_PREFIX = 'apnaa:e2ee:keys:';
const HKDF_SALT = new TextEncoder().encode('apnaa-e2ee-v2');

type StoredEcdh = { pub: JsonWebKey; priv: JsonWebKey; pubStr: string };
type StoredFamilyKeys = Record<string, string>; // key_id -> base64 raw 32-byte AES key

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function computeKeyId(raw: Uint8Array): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', raw.buffer as ArrayBuffer));
  return Array.from(hash.slice(0, 12))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function importAesKey(rawB64: string): Promise<CryptoKey> {
  const raw = fromBase64(rawB64);
  return crypto.subtle.importKey('raw', raw.buffer as ArrayBuffer, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function getLegacyKeyRaw(): Promise<string> {
  const existing = localStorage.getItem(LEGACY_KEY_STORAGE);
  if (existing) return existing;
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const exported = new Uint8Array(await crypto.subtle.exportKey('raw', key));
  const b64 = toBase64(exported);
  localStorage.setItem(LEGACY_KEY_STORAGE, b64);
  return b64;
}

function loadFamilyKeyMap(familyId: string): StoredFamilyKeys {
  try {
    const raw = localStorage.getItem(FAMILY_KEYS_PREFIX + familyId);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as StoredFamilyKeys) : {};
  } catch {
    return {};
  }
}

function saveFamilyKeyMap(familyId: string, map: StoredFamilyKeys): void {
  try {
    // A second tab may have learned another key during asynchronous unwrap.
    localStorage.setItem(FAMILY_KEYS_PREFIX + familyId, JSON.stringify({ ...loadFamilyKeyMap(familyId), ...map }));
  } catch {
    // Storage quota or private browsing; keys remain usable if already stored.
  }
}

let activeFamilyId = '';
let inflightSync: Promise<boolean> | null = null;
let queuedSync: Promise<boolean> | undefined;
let publishedDeviceId = '';
let lastExchange: { family: string; device: string; at: number } | undefined;

export function setActiveEncryptionFamily(familyId: string | null) {
  if (familyId !== activeFamilyId) {
    lastExchange = undefined;
    inflightSync = null;
    queuedSync = undefined;
  }
  activeFamilyId = familyId ?? '';
}

async function getOrCreateEcdh(): Promise<StoredEcdh> {
  try {
    const saved = localStorage.getItem(ECDH_STORAGE);
    if (saved) {
      const parsed = JSON.parse(saved) as StoredEcdh;
      if (parsed?.pub?.x && parsed?.pub?.y && parsed?.priv?.d && parsed.pubStr) {
        return parsed;
      }
    }
  } catch {
    // Regenerate below if corrupted.
  }
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const fullPub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const pub: JsonWebKey = { kty: 'EC', crv: 'P-256', x: fullPub.x, y: fullPub.y };
  const stored: StoredEcdh = { pub, priv, pubStr: JSON.stringify(pub) };
  localStorage.setItem(ECDH_STORAGE, JSON.stringify(stored));
  return stored;
}

async function deriveWrapKey(
  privJwk: JsonWebKey,
  peerPubJwk: JsonWebKey,
  familyId: string,
): Promise<CryptoKey> {
  const privKey = await crypto.subtle.importKey(
    'jwk',
    privJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
  const pubKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: peerPubJwk.x, y: peerPubJwk.y },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pubKey }, privKey, 256);
  const hkdfKey = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: HKDF_SALT,
      info: new TextEncoder().encode(familyId),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function wrapRawKey(
  rawKeyB64: string,
  myPriv: JsonWebKey,
  targetPubStr: string,
  familyId: string,
): Promise<string> {
  const targetPub = JSON.parse(targetPubStr) as JsonWebKey;
  const wrapKey = await deriveWrapKey(myPriv, targetPub, familyId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const rawBytes = fromBase64(rawKeyB64);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrapKey, rawBytes.buffer as ArrayBuffer),
  );
  const combined = new Uint8Array(iv.length + ct.length);
  combined.set(iv, 0);
  combined.set(ct, iv.length);
  return toBase64(combined);
}

async function unwrapRawKey(
  wrappedB64: string,
  myPriv: JsonWebKey,
  senderPubStr: string,
  familyId: string,
): Promise<string> {
  const senderPub = JSON.parse(senderPubStr) as JsonWebKey;
  const wrapKey = await deriveWrapKey(myPriv, senderPub, familyId);
  const combined = fromBase64(wrappedB64);
  const iv = combined.slice(0, 12);
  const ct = combined.slice(12);
  const rawBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    wrapKey,
    ct.buffer as ArrayBuffer,
  );
  return toBase64(new Uint8Array(rawBuf));
}

async function ensureLocalKeyForFamily(familyId: string): Promise<{ kid: string; rawB64: string }> {
  const map = loadFamilyKeyMap(familyId);
  const ids = Object.keys(map).sort();
  if (ids.length > 0) {
    const kid = ids[0]!;
    return { kid, rawB64: map[kid]! };
  }
  // Reuse the device's existing AES key so any pre-upgrade messages stay readable & shareable.
  const rawB64 = await getLegacyKeyRaw();
  const kid = await computeKeyId(fromBase64(rawB64));
  map[kid] = rawB64;
  saveFamilyKeyMap(familyId, map);
  return { kid, rawB64 };
}

/**
 * Synchronizes E2EE family AES-256-GCM keys across all authorized family devices
 * using per-device ECDH P-256 key wrapping. Returns true if new keys were learned.
 */
export async function syncFamilyKeys(force = false): Promise<boolean> {
  if (!isLiveSession()) return false;
  if (inflightSync) {
    if (!force) return inflightSync;
    // An incoming key notification can arrive mid-exchange. Run one more
    // exchange afterwards, never two writers to the same key ring at once.
    if (!queuedSync) {
      const family = activeFamilyId;
      queuedSync = inflightSync.catch(() => false).then(() => {
        if (family !== activeFamilyId) return false;
        queuedSync = undefined;
        return syncFamilyKeys(true);
      });
    }
    return queuedSync;
  }
  const job = (async () => {
    const ctx = await ensureLiveContext();
    // A burst of page reads and sends can share the same successful exchange.
    // Key notifications and failed decryptions bypass this short cooldown.
    if (!force && lastExchange?.family === ctx.familyId && lastExchange.device === ctx.deviceId &&
      Date.now() - lastExchange.at < 30000) return false;
    if (activeFamilyId !== ctx.familyId) return false;
    const ecdh = await getOrCreateEcdh();
    if (publishedDeviceId !== ctx.deviceId) {
      await apnaaApi.publishEncKey(ctx.deviceId, ecdh.pubStr);
      publishedDeviceId = ctx.deviceId;
    }
    const state = await apnaaApi.keyExchange(ctx.familyId);
    if (activeFamilyId !== ctx.familyId) return false;
    const map = loadFamilyKeyMap(ctx.familyId);
    let learnedNew = false;

    // 1. Unwrap any key boxes addressed to this device.
    for (const box of state.boxes) {
      if (map[box.key_id]) continue;
      try {
        const rawB64 = await unwrapRawKey(box.wrapped_key, ecdh.priv, box.sender_pub_jwk, ctx.familyId);
        const verifyId = await computeKeyId(fromBase64(rawB64));
        if (verifyId === box.key_id) {
          map[box.key_id] = rawB64;
          learnedNew = true;
        }
      } catch {
        // Ignore unparseable/foreign boxes safely.
      }
    }

    // 2. Ensure this family has at least one local AES-256 key ready to share.
    if (Object.keys(map).length === 0) {
      const legacyRaw = await getLegacyKeyRaw();
      const legacyKid = await computeKeyId(fromBase64(legacyRaw));
      map[legacyKid] = legacyRaw;
    }
    if (activeFamilyId !== ctx.familyId) return false;
    saveFamilyKeyMap(ctx.familyId, map);
    if (learnedNew) window.dispatchEvent(new CustomEvent('apnaa:keys-ready', { detail: ctx.familyId }));

    // 3. Wrap all keys we hold for any family device missing them.
    const existingSet = new Set(state.existing.map((e) => `${e.device_id}:${e.key_id}`));
    const uploads: Array<{
      device_id: string;
      key_id: string;
      sender_pub_jwk: string;
      wrapped_key: string;
    }> = [];
    const heldIds = Object.keys(map);
    for (const dev of state.devices) {
      for (const kid of heldIds) {
        if (existingSet.has(`${dev.id}:${kid}`)) continue;
        try {
          const wrapped_key = await wrapRawKey(map[kid]!, ecdh.priv, dev.enc_public_key, ctx.familyId);
          uploads.push({
            device_id: dev.id,
            key_id: kid,
            sender_pub_jwk: ecdh.pubStr,
            wrapped_key,
          });
        } catch {
          // Skip device with malformed public key.
        }
      }
    }
    for (let i = 0; i < uploads.length; i += 50) {
      await apnaaApi.uploadKeyBoxes(ctx.familyId, uploads.slice(i, i + 50));
    }
    lastExchange = { family: ctx.familyId, device: ctx.deviceId, at: Date.now() };
    return learnedNew;
  })();
  inflightSync = job;
  try {
    return await job;
  } finally {
    if (inflightSync === job) inflightSync = null;
  }
}

export function getOrCreateDevicePublicIdentity(): string {
  const existing = localStorage.getItem(DEVICE_KEY_STORAGE);
  if (existing && /^[A-Za-z0-9+/]{43}=$/.test(existing)) return existing;
  const random = new Uint8Array(32);
  crypto.getRandomValues(random);
  const encoded = toBase64(random);
  localStorage.setItem(DEVICE_KEY_STORAGE, encoded);
  return encoded;
}

async function tryDecryptWithKey(
  rawB64: string,
  ivB64: string,
  ctB64: string,
): Promise<string | null> {
  try {
    const key = await importAesKey(rawB64);
    const iv = fromBase64(ivB64);
    const ct = fromBase64(ctB64);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      ct.buffer as ArrayBuffer,
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

export const e2eeAdapter = {
  getFamilyEncryptionSummary(): EncryptionStatusSummary {
    return {
      isEnabled: true,
      humanLabel: 'Private to your family',
      explanation:
        'Chats, voice notes, photos, memories, family trees and personal stories use end-to-end encryption. Apnaa can read shared questions, text answers, calendar entries, recipes, traditions and courtyard settings to sync them across family devices. These are encrypted on the server.',
      safetyPhrase: getOrCreateDevicePublicIdentity().slice(0, 24),
    };
  },

  async encryptPayloadForStorage(plaintext: string): Promise<string> {
    const fid = activeFamilyId;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plaintext);

    if (isLiveSession() && fid) {
      const { kid, rawB64 } = await ensureLocalKeyForFamily(fid);
      const key = await importAesKey(rawB64);
      const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
      const payload = JSON.stringify({
        v: 2,
        kid,
        iv: toBase64(iv),
        ct: toBase64(new Uint8Array(cipherBuf)),
      });
      return toBase64(new TextEncoder().encode(payload));
    }

    const rawB64 = await getLegacyKeyRaw();
    const key = await importAesKey(rawB64);
    const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    const payload = JSON.stringify({
      v: 1,
      iv: toBase64(iv),
      ct: toBase64(new Uint8Array(cipherBuf)),
    });
    return toBase64(new TextEncoder().encode(payload));
  },

  async decryptPayloadFromStorage(ciphertext: string): Promise<string> {
    try {
      const jsonStr = new TextDecoder().decode(fromBase64(ciphertext));
      const parsed = JSON.parse(jsonStr) as {
        v?: number;
        kid?: string;
        iv?: string;
        ct?: string;
      };
      if ((parsed.v !== 1 && parsed.v !== 2) || !parsed.iv || !parsed.ct) return ciphertext;

      const fid = activeFamilyId;
      const map = fid ? loadFamilyKeyMap(fid) : {};

      // Fast path for v2 envelope with matching key id.
      if (parsed.v === 2 && parsed.kid && map[parsed.kid]) {
        const hit = await tryDecryptWithKey(map[parsed.kid]!, parsed.iv, parsed.ct);
        if (hit !== null) return hit;
      }

      // Try all known family keys (covers legacy v1 envelopes shared across devices too).
      for (const rawB64 of Object.values(map)) {
        const hit = await tryDecryptWithKey(rawB64, parsed.iv, parsed.ct);
        if (hit !== null) return hit;
      }

      // Finally try the device's own legacy key.
      const legacy = localStorage.getItem(LEGACY_KEY_STORAGE);
      if (legacy) {
        const hit = await tryDecryptWithKey(legacy, parsed.iv, parsed.ct);
        if (hit !== null) return hit;
      }

      return ciphertext;
    } catch {
      return ciphertext;
    }
  },
};

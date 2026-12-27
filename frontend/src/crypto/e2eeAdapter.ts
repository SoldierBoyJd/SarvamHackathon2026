/**
 * End-to-End Encryption (E2EE) Adapter using WebCrypto AES-256-GCM.
 * Keys remain on the client device and are never transmitted to the backend.
 */
export interface EncryptionStatusSummary {
  isEnabled: boolean;
  humanLabel: string;
  explanation: string;
  safetyPhrase: string;
}

const KEY_STORAGE = 'apnaa:e2ee:aes256';
const DEVICE_KEY_STORAGE = 'apnaa:device:identity';

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function getOrCreateFamilyKey(): Promise<CryptoKey> {
  const existing = localStorage.getItem(KEY_STORAGE);
  if (existing) {
    const raw = fromBase64(existing);
    return crypto.subtle.importKey('raw', raw.buffer as ArrayBuffer, { name: 'AES-GCM' }, false, [
      'encrypt',
      'decrypt',
    ]);
  }
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const exported = new Uint8Array(await crypto.subtle.exportKey('raw', key));
  localStorage.setItem(KEY_STORAGE, toBase64(exported));
  return key;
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

export const e2eeAdapter = {
  getFamilyEncryptionSummary(): EncryptionStatusSummary {
    return {
      isEnabled: true,
      humanLabel: 'Private to your family',
      explanation:
        'Messages, voice notes, and memories are encrypted on your device with AES-256-GCM before leaving this browser.',
      safetyPhrase: getOrCreateDevicePublicIdentity().slice(0, 24),
    };
  },

  async encryptPayloadForStorage(plaintext: string): Promise<string> {
    const key = await getOrCreateFamilyKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plaintext);
    const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    const payload = JSON.stringify({
      v: 1,
      iv: toBase64(iv),
      ct: toBase64(new Uint8Array(cipherBuf)),
    });
    // Canonical base64 (>= 32 bytes) compatible with backend Binary validator.
    return toBase64(new TextEncoder().encode(payload));
  },

  async decryptPayloadFromStorage(ciphertext: string): Promise<string> {
    try {
      const jsonStr = new TextDecoder().decode(fromBase64(ciphertext));
      const parsed = JSON.parse(jsonStr) as { v?: number; iv?: string; ct?: string };
      if (parsed.v !== 1 || !parsed.iv || !parsed.ct) return ciphertext;
      const key = await getOrCreateFamilyKey();
      const iv = fromBase64(parsed.iv);
      const ct = fromBase64(parsed.ct);
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
        key,
        ct.buffer as ArrayBuffer,
      );
      return new TextDecoder().decode(plainBuf);
    } catch {
      // Fallback for demo/legacy plaintext items.
      return ciphertext;
    }
  },
};

/**
 * End-to-End Encryption (E2EE) Adapter Interface.
 * Keeps cryptographic details separated from UI components.
 * Replace the mock implementation with WebCrypto / Signal-protocol bindings later.
 */
export interface EncryptionStatusSummary {
  isEnabled: boolean;
  humanLabel: string;
  explanation: string;
  safetyPhrase: string;
}

export const e2eeAdapter = {
  getFamilyEncryptionSummary(): EncryptionStatusSummary {
    return {
      isEnabled: true,
      humanLabel: 'Private to your family',
      explanation:
        'Messages, voice notes, and memories are locked on your device before they leave. Only your verified family members can open them.',
      safetyPhrase: 'cedar · monsoon · lantern · 42',
    };
  },

  async encryptPayloadForStorage(plaintext: string): Promise<string> {
    // Future: WebCrypto AES-GCM using local family master key
    return plaintext;
  },

  async decryptPayloadFromStorage(ciphertext: string): Promise<string> {
    // Future: WebCrypto AES-GCM decryption
    return ciphertext;
  },
};


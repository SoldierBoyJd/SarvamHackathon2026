# Encryption boundary

The API transports opaque, canonical standard base64. The provisional mls10 label selects a single wire contract. An envelope carries protocol and ciphertext. The binary field accepts at least 32 decoded bytes and up to 90,000 encoded characters. Public identity is a 32-byte value. A package includes protocol and data. Unknown fields such as plaintext or private_key are rejected. No server-side message or media encryption keys exist.

This validation only checks framing and bounds. No MLS implementation, signature validation, group epochs, authenticated welcomes, client trust verification or key recovery has been integrated. Do not mistake base64 for encryption. Before deployment select a reviewed interoperable client library and ciphersuite, test package verification and replay protection, and rotate group membership keys after removal. Never send serialized private-key objects.

The frontend e2eeAdapter is a demonstration pass-through. Never connect it to EncryptedQueue. On the client, encrypt tags, captions, story text, event details and ordered attachment manifests with their integrity metadata. The server sees public identities, package sizes, operation IDs, device and membership graphs, timing, delivery state, attachment sizes, dates and categories. WebRTC transport security alone cannot establish end-to-end security through an SFU.

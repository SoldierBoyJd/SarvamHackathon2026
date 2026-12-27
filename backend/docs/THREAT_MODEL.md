# Threat model

| Threat | Existing control | Remaining work |
|---|---|---|
| Malicious family member substitutes resource UUIDs | Server-side membership, recipient and author checks, composite foreign keys | Review new routes for authorization and metadata enumeration |
| Cookie replay or cross-site writes | Random cookie, keyed database digest, expiry, revocation, Origin and custom header | XSS can still issue permitted requests. Harden frontend CSP and dependency review |
| Compromised device or directory substitutes keys | Public directory only and device revocation | Add verified key binding, client signatures, transparency and MLS removal commits before real use |
| Out-of-order retries | Serialized family sequence, unique operation receipts, version conflict responses | Entry creation is online-only and lacks durable operation IDs |
| Storage URL leak | Immutable scoped writes, short GET leases | Leases can survive removal for two minutes. Rotate client keys and avoid caching links |
| Provider timeout consumes credits | Durable worst-case hold with no auto retry | Verify account rate bound, enforce provider spend cap, reconcile incidents |
| Insider or database disclosure | Opaque content fields, minimized logs | Activity timing, family relationships, names, dates and categories remain visible |
| Process loss or overload | Bounded pool, queues, request sizes, indexed replay | Load test, edge limits, reconnect UX, backup drills and worker coordination |
| Revocation races | Per-request and per-signaling checks | In-flight responses and previously copied data cannot be recalled |

A malicious client can put arbitrary bytes into a ciphertext field. The server cannot certify that clients actually encrypted their content. Explicit AI sharing temporarily exposes selected PCM and transcript to the server and provider.

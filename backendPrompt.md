
# MASTER ENGINEERING PROMPT: APNAA BACKEND

You are acting as a principal backend architect, senior Python engineer, database architect, application security engineer and AI infrastructure engineer.

Your responsibility is to design and implement the complete backend foundation for **Apnaa**, a private, AI-powered family connection platform.

This is a serious product engineering project, not a tutorial application or a basic CRUD backend.

You must build a secure, scalable, resource-efficient and maintainable backend that integrates with the existing React frontend and supports the product's long-term architecture.

Do not simply generate boilerplate.

Understand the product, inspect the existing repository, evaluate architectural decisions, implement carefully, test thoroughly and document everything.

---

# 1. PRODUCT CONTEXT

## Product name: Apnaa

Apnaa is a private digital home where families can connect, preserve memories and create meaningful experiences across generations, languages and distances.

The platform combines:

- Private conversations.
- Voice and video calls.
- Family memories and stories.
- Multilingual communication.
- AI-powered voice transcription and translation.
- Family activities and shared experiences.
- Digital preservation of family traditions.
- Future-oriented experiences such as encrypted time capsules.

Our objective is not to build another messaging application.

We are building a family connection ecosystem.

### Five product pillars

1. CONNECT — Communication and calls.
2. PRESERVE — Stories, photographs and memories.
3. EXPERIENCE — Activities, games and shared experiences.
4. UNDERSTAND — AI-powered multilingual communication.
5. PROTECT — Privacy, encryption and user control.

The backend must support these pillars through a coherent modular architecture.

---

# 2. LOCKED TECHNOLOGY STACK

These decisions are finalized. Do not replace them without identifying a genuine technical limitation and explaining it first.

| Layer | Technology |
|---|---|
| Programming language | Python |
| Backend framework | FastAPI |
| API architecture | REST + WebSocket |
| Architecture pattern | Modular monolith |
| Database | PostgreSQL |
| Database hosting | Neon |
| ORM | SQLAlchemy 2.x |
| Database driver | asyncpg |
| Migrations | Alembic |
| Data validation | Pydantic 2 |
| Authentication provider | Supabase Auth |
| Object storage | Cloudflare R2 |
| Frontend | React + TypeScript + Vite |
| Local frontend database | IndexedDB + Dexie |
| AI provider | Sarvam AI |
| AI integration | Centralized AI Gateway |
| Realtime | FastAPI WebSockets initially |
| Calls | WebRTC |
| Future group-call infrastructure | SFU, evaluating LiveKit |
| Deployment | Conventional Python hosting runtime |
| Edge and frontend infrastructure | Cloudflare |

### Important infrastructure boundaries

Cloudflare will be responsible for:

- Frontend hosting.
- CDN.
- DNS and edge security.
- Static assets.
- Cloudflare R2 object storage.
- Selected serverless functionality where justified.

FastAPI will initially run on a conventional Python hosting runtime.

Do not force the complete Python application into Cloudflare Workers.

Neon PostgreSQL is the primary persistent relational database.

Do not introduce MySQL, MongoDB, Redis, Kafka or Kubernetes without a demonstrated requirement.

---

# 3. BACKEND ARCHITECTURE

Use a modular monolith.

Do not start with microservices.

All business modules should have clearly defined responsibilities and interfaces while sharing one well-structured backend application.

Suggested architecture:

```text
                 APNAA FRONTEND
               React + TypeScript
                       |
                       |
                 HTTPS / WSS
                       |
                       v
              CLOUDFLARE EDGE
                       |
                       v
               FASTAPI APPLICATION
                       |
       +---------------+---------------+
       |               |               |
       v               v               v
   AUTH MODULE     FAMILY MODULE    DEVICE MODULE
       |               |               |
       +---------------+---------------+
                       |
       +---------------+---------------+
       |               |               |
       v               v               v
  MESSAGING         MEMORIES        ACTIVITIES
       |               |               |
       +---------------+---------------+
                       |
       +---------------+---------------+
       |               |               |
       v               v               v
   SYNC ENGINE       AI GATEWAY      CALL SIGNALING
       |               |               |
       |               v               |
       |           SARVAM AI            |
       |                               |
       +---------------+---------------+
                       |
             DATA ACCESS LAYER
                       |
            +----------+----------+
            |                     |
            v                     v
       NEON POSTGRESQL       CLOUDFLARE R2
```

The backend must remain modular, testable and easy to extend.

---

# 4. REPOSITORY STRUCTURE

Build a clean feature-based structure.

```text
backend/
├── app/
│   ├── main.py
│   │
│   ├── api/
│   │   ├── v1/
│   │   │   ├── router.py
│   │   │   ├── auth.py
│   │   │   ├── users.py
│   │   │   ├── families.py
│   │   │   ├── devices.py
│   │   │   ├── conversations.py
│   │   │   ├── messages.py
│   │   │   ├── memories.py
│   │   │   ├── activities.py
│   │   │   ├── events.py
│   │   │   ├── media.py
│   │   │   ├── synchronization.py
│   │   │   ├── ai.py
│   │   │   └── calls.py
│   │   │
│   │   └── dependencies.py
│   │
│   ├── core/
│   │   ├── config.py
│   │   ├── security.py
│   │   ├── permissions.py
│   │   ├── logging.py
│   │   ├── exceptions.py
│   │   ├── rate_limiting.py
│   │   └── middleware.py
│   │
│   ├── modules/
│   │   ├── auth/
│   │   ├── users/
│   │   ├── families/
│   │   ├── devices/
│   │   ├── conversations/
│   │   ├── messages/
│   │   ├── cryptography/
│   │   ├── memories/
│   │   ├── activities/
│   │   ├── events/
│   │   ├── media/
│   │   ├── synchronization/
│   │   ├── ai/
│   │   ├── calls/
│   │   └── audit/
│   │
│   ├── database/
│   │   ├── base.py
│   │   ├── session.py
│   │   ├── models/
│   │   └── repositories/
│   │
│   ├── integrations/
│   │   ├── supabase/
│   │   ├── neon/
│   │   ├── cloudflare_r2/
│   │   └── sarvam/
│   │
│   ├── schemas/
│   └── workers/
│
├── migrations/
│
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── security/
│   ├── synchronization/
│   └── fixtures/
│
├── scripts/
│
├── docs/
│
├── .env.example
├── requirements.txt
├── pyproject.toml
├── alembic.ini
├── Dockerfile
├── docker-compose.yml
└── README.md
```

You may improve this organization when technically justified, but preserve clear module boundaries.

---

# 5. AUTHENTICATION AND AUTHORIZATION

Use Supabase Auth as the identity provider.

The backend must not implement its own password authentication system.

### Authentication requirements

- User registration.
- Email verification.
- Login and logout.
- Session validation.
- Session expiration.
- Session revocation.
- OAuth readiness.
- Password reset support through the identity provider.
- Secure account lifecycle.

### Session architecture

Implement a secure browser session architecture compatible with the existing frontend.

Preferred approach:

1. Supabase performs identity authentication.
2. Backend verifies the Supabase-issued identity token.
3. Backend establishes an application session where required.
4. Browser receives a secure, opaque session cookie.
5. Cookie uses HttpOnly, Secure and appropriate SameSite settings.
6. CSRF protection is enforced for cookie-authenticated state-changing requests.
7. Session rotation and revocation are supported.

Do not duplicate authentication state unnecessarily.

Do not put long-lived credentials or session secrets in localStorage.

Validate token signature, issuer, audience and expiration. Use the appropriate Supabase-supported verification mechanism.

### Authorization

Authentication does not mean permission to access every resource.

Implement resource-level authorization.

Examples:

- Users can access only their own permitted profile information.
- Family members can access only resources belonging to families they are authorized to join.
- Administrators can manage permitted family membership operations.
- Removed members lose future access to protected resources.
- Device revocation must be enforced.

Never trust a `family_id`, `user_id`, role or permission sent by the frontend without server-side verification.

PostgreSQL Row-Level Security may be used as defense in depth. If implemented, make tenant context transaction-scoped and safe under connection pooling.

---

# 6. FAMILY MANAGEMENT

Implement the family module.

### Required features

- Create a family.
- Update family metadata.
- View family information.
- Invite members.
- Accept and reject invitations.
- Revoke invitations.
- Remove members.
- Change member roles.
- View family membership.
- Manage family ownership.

### Suggested roles

- Owner.
- Administrator.
- Member.

Permissions must be defined centrally and enforced server-side.

An invitation must be single-use or otherwise safely idempotent, expire appropriately and be bound to the intended recipient where applicable.

Family membership operations must be transactional.

---

# 7. DEVICE IDENTITY AND KEY MANAGEMENT

E2EE is a foundational requirement.

The backend must support device identity and public-key distribution without becoming a decryption authority.

### Device functionality

- Register device.
- List active devices.
- Revoke device.
- Update device metadata.
- Publish public identity information.
- Publish public key packages or prekeys according to the selected protocol.
- Retrieve authorized public key material.
- Track device revocation state.

### Cryptographic boundary

The backend must never receive or persist user private encryption keys.

Do not invent a cryptographic protocol.

Do not implement Signal or MLS cryptography manually.

The browser/client crypto package is responsible for encryption and decryption.

The backend stores and routes appropriately validated encrypted envelopes and public key metadata.

### Message architecture

```text
Sender device
     |
     v
Client-side encryption
     |
     v
Encrypted message envelope
     |
     v
FastAPI authorization
     |
     v
PostgreSQL persistence
     |
     v
Authorized recipient synchronization
     |
     v
Client-side decryption
```

The backend must not be able to read the normal private message body.

Document any metadata the server necessarily observes.

---

# 8. CONVERSATIONS AND MESSAGING

Implement a secure messaging backend.

### Required functionality

- Create conversation.
- Retrieve authorized conversation list.
- Retrieve paginated encrypted messages.
- Send encrypted messages.
- Message acknowledgement.
- Message delivery state.
- Message synchronization.
- Conversation membership.
- Conversation archival.
- Read-state metadata where compatible with privacy goals.

### Encrypted message fields

A message record may contain:

- Message ID.
- Conversation ID.
- Sender device ID.
- Encrypted payload.
- Protocol metadata.
- Client operation ID.
- Creation timestamp.
- Server sequence.
- Delivery metadata.

Use a defined schema for encrypted envelopes. Validate format, version, size and required fields without attempting to decrypt content.

### Important constraints

- Messages must never be stored as ordinary plaintext.
- Server logs must not contain message bodies.
- Never send a delivery acknowledgement before durable persistence.
- Use idempotency keys to prevent duplicated messages during retries.
- Provide pagination.
- Avoid loading entire conversation histories.
- Do not silently overwrite immutable messages.

---

# 9. CLOUDFARE R2 MEDIA STORAGE

Implement private object storage using Cloudflare R2.

Use R2 for:

- Encrypted photographs.
- Encrypted voice messages.
- Encrypted video attachments.
- Other approved encrypted media.

### Upload workflow

1. User selects media.
2. Client encrypts the file.
3. Backend authenticates and checks resource permissions.
4. Backend issues a short-lived upload authorization or presigned URL.
5. Browser uploads ciphertext directly to R2.
6. Backend verifies and finalizes attachment metadata.
7. Recipient obtains authorized download access.

### Security requirements

- Private buckets only.
- No public permanent media links.
- Short-lived access URLs.
- Validate upload sizes and content metadata.
- Scope object access to authorized resources.
- Prevent arbitrary object-key access.
- Store encryption metadata separately from sensitive content.
- Never store media encryption keys on the backend.

Do not proxy every large file through FastAPI when direct authorized uploads are appropriate.

---

# 10. OFFLINE-FIRST SYNCHRONIZATION ENGINE

This is a core part of Apnaa.

The frontend uses IndexedDB + Dexie.

The backend must support reliable incremental synchronization.

### Requirements

- Durable outgoing operation handling.
- Incremental pull synchronization.
- Cursor-based pagination.
- Idempotent writes.
- Duplicate detection.
- Server acknowledgements.
- Retry compatibility.
- Resumable media uploads.
- Conflict handling.
- Deleted-record tombstones where necessary.

### Synchronization protocol

Implement typed operations, not arbitrary unrestricted JSON database mutations.

A synchronization operation should contain:

- `operation_id`
- `device_id`
- `operation_type`
- `resource_id`
- `payload`
- `client_timestamp`
- `schema_version`

The server should:

1. Authenticate the device.
2. Verify family membership and resource permissions.
3. Validate the operation schema.
4. Check idempotency.
5. Apply the permitted operation transactionally.
6. Return a durable acknowledgement.
7. Update the client's synchronization cursor.

### Synchronization APIs

Provide an API similar to:

`POST /api/v1/sync/push`

`GET /api/v1/sync/pull?cursor=...`

`GET /api/v1/sync/status`

Use server-assigned ordering or a monotonically increasing sequence for incremental updates. Do not depend on client timestamps for authoritative ordering.

### Conflict rules

- Messages are immutable after creation except for explicitly supported operations.
- Memory edits use versioning.
- Conflicts must be reported and resolved explicitly.
- No silent data loss.
- Pending operations must remain retryable.

The server must support client synchronization without requiring continuous polling.

---

# 11. MEMORIES AND FAMILY ACTIVITIES

Implement the memory and activity modules.

### Memories

Support:

- Creating memories.
- Editing permitted metadata.
- Retrieving memories.
- Memory timelines.
- Categories and tags.
- Encrypted media references.
- Story metadata.
- Ownership and family permissions.
- Versioning.

Private story content must be encrypted on the client.

### Activities

Support:

- Daily family question.
- Activity templates.
- Family activity creation.
- Member participation.
- Encrypted responses where required.
- Activity status.
- Completion metadata.

Do not implement an unnecessary complex gamification engine.

Make activities extensible.

### Events

Support:

- Birthdays.
- Anniversaries.
- Family gatherings.
- Shared dates.
- Event creation and modification.
- Authorized member visibility.

Sensitive event details may be client-encrypted.

---

# 12. SARVAM AI GATEWAY

This is one of the most critical backend modules.

Sarvam integrations must be centralized.

The frontend must never call Sarvam directly.

All provider credentials remain server-side.

### Planned model capabilities

| Model | Intended feature |
|---|---|
| Saaras V4 | Speech transcription |
| Sarvam Translate | Translation |
| Mayura | Alternative translation capability |
| Sarvam 105B | Contextual memory assistance |
| Bulbul V4 Flash | Speech synthesis |

Before implementing, consult the current official Sarvam API documentation.

Verify:
- Current model identifiers.
- Endpoints.
- Authentication method.
- Input formats.
- Language support.
- Response format.
- Usage and billing semantics.
- Request limits.

Do not invent endpoints, model identifiers or pricing.

### First implementation priority

Start with one verified voice transcription operation using Saaras V4.

Do not integrate all models simultaneously.

### AI request workflow

```text
User initiates AI action
          |
          v
Validate authentication
          |
          v
Validate explicit consent
          |
          v
Check allowed operation
          |
          v
Check cache
          |
          v
Estimate operation usage
          |
          v
Atomically reserve budget
          |
          v
Call Sarvam provider adapter
          |
          v
Record actual usage
          |
          v
Return result to authorized device
```

### E2EE and AI exception

Normally, the backend cannot decrypt family content.

For AI processing, the user must explicitly authorize selected content to be shared with the AI processing service.

The device must make this data-sharing action visible and intentional.

The backend must not silently decrypt messages or automatically process private content.

Record the consent reference and processing metadata, not the plaintext content in usage logs.

### Strict credit budget

Available Sarvam budget: **1,100 credits**.

Create a configurable global maximum.

Requirements:

- Atomic budget reservations.
- Per-operation budget limits.
- Per-user or per-family limits where appropriate.
- Rate limits.
- Idempotent AI requests.
- Concurrency protection.
- Actual usage reconciliation.
- Cache support where privacy permits.
- Automatic rejection when the budget is exhausted.
- No silent model fallback.
- No unapproved background processing.

Never assume one request costs a fixed number of credits without verified usage data.

No live Sarvam calls during ordinary automated tests.

Use mocked providers and an explicitly invoked smoke-test script for live verification.

---

# 13. WEBSOCKET AND CALL SIGNALING

### Realtime messaging

Use FastAPI WebSockets initially.

Support:

- Authenticated WebSocket connections.
- Connection lifecycle.
- Message notifications.
- Delivery acknowledgements.
- Presence where appropriate.
- Reconnection.
- Authorization checks.
- Basic connection rate limits.

Presence should be ephemeral and must not be treated as authoritative persistent state.

Use WebSockets for realtime notifications, not as a substitute for durable PostgreSQL storage and offline synchronization.

### Calling

Calls use WebRTC.

The backend may support signaling:

- Call initiation.
- Incoming-call notification.
- Call acceptance.
- Call rejection.
- Call termination.
- SDP exchange.
- ICE candidate exchange.
- Participant authorization.

Do not build a media server inside FastAPI.

TURN and the group-call SFU are separate infrastructure concerns.

Future group-call implementation should evaluate LiveKit.

E2EE media must be separately designed and verified. Ordinary WebRTC transport encryption does not automatically guarantee end-to-end media encryption through an SFU.

Do not claim the calling system is production-ready until its media security and connectivity have been tested.

---

# 14. POSTGRESQL DATABASE DESIGN

Use Neon PostgreSQL.

Implement normalized relational tables with appropriate constraints and indexes.

### Initial tables

Identity:
- users
- sessions

Devices:
- devices
- device_key_packages
- device_revocations

Families:
- families
- family_members
- invitations

Messaging:
- conversations
- conversation_members
- encrypted_messages
- message_receipts

Synchronization:
- sync_cursors
- operation_receipts
- resource_versions
- deleted_resource_tombstones

Memories:
- memories
- memory_media
- memory_versions

Activities:
- activities
- activity_participants
- encrypted_activity_responses

Events:
- family_events

Media:
- encrypted_attachments
- media_upload_sessions

AI:
- ai_consents
- ai_usage_events
- ai_budget_pools
- ai_budget_reservations
- ai_request_records

Calls:
- calls
- call_participants
- call_signaling_records where persistence is justified

Security:
- audit_events

### Database requirements

- Foreign keys.
- Unique constraints.
- Appropriate indexes.
- Transactional operations.
- Safe migrations.
- Timestamp conventions.
- Explicit family ownership.
- Efficient pagination.
- Query profiling.
- Connection pooling.
- Consistent soft-delete or tombstone policy.

Do not create every possible table without understanding the corresponding feature.

Document the schema and relationship decisions.

Use Alembic migrations from the beginning.

Never make untracked production schema changes.

---

# 15. SECURITY REQUIREMENTS

Security is a first-class architectural requirement.

Implement:

- Strict input validation.
- Authentication and authorization on protected APIs.
- CSRF protection for cookie-authenticated requests.
- CORS allowlist.
- Request-size limits.
- Rate limiting.
- Secure headers.
- Secure secrets management.
- SQL injection protection through safe query construction.
- Resource-level permission checks.
- Safe error responses.
- Session revocation.
- Device revocation.
- Privacy-preserving audit logs.
- WebSocket authentication.
- Secure signed media access.

### Logging

Never log:

- Plaintext messages.
- Private keys.
- Access tokens.
- Session secrets.
- Passwords.
- Sensitive personal story content.
- Full raw AI request payloads.

Logs should contain operational metadata and correlation IDs only.

### Abuse prevention

Prepare protection against:

- Invitation abuse.
- Repeated authentication attempts.
- Spam messages.
- Unauthorized media requests.
- AI budget abuse.
- WebSocket connection abuse.
- Resource enumeration.

---

# 16. CACHING AND RESOURCE EFFICIENCY

We want Apnaa to remain lightweight and inexpensive to operate.

Do not introduce Redis initially.

Use:

- Small bounded in-process LRU caches.
- Database indexes.
- Pagination.
- Efficient database queries.
- IndexedDB for client-side persistent caching.
- HTTP caching for static assets.
- Short-lived operational metadata caches where safe.
- Encrypted AI result caching only when authorized and properly scoped.

Never cache server-side plaintext family content or private keys.

Every cache must have:
- A defined purpose.
- Maximum size.
- Invalidation strategy.
- Expiration policy.
- Security classification.

Do not evict unsynchronized client data.

Avoid unnecessary background jobs and database polling.

Do not repeatedly query PostgreSQL when cached or incremental data is sufficient.

---

# 17. API DESIGN

Use REST endpoints under:

`/api/v1/`

Follow consistent naming conventions.

Implement clear request and response schemas.

Use appropriate HTTP status codes.

Provide consistent error structures.

### Proposed API groups

Authentication:
- `/auth/session/exchange`
- `/auth/me`
- `/auth/logout`

Families:
- `/families`
- `/families/{family_id}`
- `/families/{family_id}/members`
- `/families/{family_id}/invitations`

Devices:
- `/devices/register`
- `/devices`
- `/devices/{device_id}/revoke`
- `/devices/{device_id}/key-packages`

Conversations:
- `/conversations`
- `/conversations/{conversation_id}`
- `/conversations/{conversation_id}/messages`

Memories:
- `/families/{family_id}/memories`
- `/memories/{memory_id}`

Activities:
- `/families/{family_id}/activities`
- `/activities/{activity_id}/responses`

Media:
- `/media/upload-session`
- `/media/{attachment_id}/download-authorisation`

Synchronization:
- `/sync/push`
- `/sync/pull`
- `/sync/status`

AI:
- `/ai/transcribe`
- `/ai/translate`
- `/ai/summarize`

Calls:
- `/calls`
- `/calls/{call_id}/signaling`

These are proposed contracts. Align actual routes and schemas with the frontend rather than inventing incompatible interfaces.

Expose accurate OpenAPI documentation in development.

---

# 18. FRONTEND INTEGRATION

Inspect the existing React frontend repository before implementation.

Understand:

- Existing routes.
- Authentication interfaces.
- TypeScript models.
- Application state.
- Mock data.
- Existing service abstractions.
- Offline database structure.
- Navigation and feature modules.

Build backend APIs that match the actual frontend requirements.

Create:

- Typed API request and response schemas.
- An API integration guide.
- Consistent error responses.
- Authentication integration instructions.
- Environment variable documentation.
- Example API calls.
- Frontend integration adapters where needed.

Do not invent frontend fields or silently change existing interfaces.

Coordinate any necessary contract changes and document them.

All mock services should remain easy to replace with live API services.

---

# 19. TESTING STRATEGY

Use pytest and appropriate async test tooling.

### Unit tests

- Authentication helpers.
- Authorization policies.
- Family permission logic.
- Idempotency.
- Synchronization logic.
- Budget reservations.
- AI provider adapters.
- Validation.

### Integration tests

- Neon-compatible PostgreSQL schema.
- Transactions.
- Database migrations.
- Family membership workflows.
- Message persistence.
- Media authorization.
- Session lifecycle.
- Synchronization.

### Security tests

- Access another family's resources.
- Reuse revoked sessions.
- Access with a revoked device.
- Request unauthorized media.
- Modify family identifiers.
- Replay duplicate operations.
- Exceed AI budget.
- Access unauthorized WebSocket connections.

All such attempts should fail safely.

### Offline synchronization tests

- Duplicate push requests.
- Disconnected clients.
- Multiple queued messages.
- Delayed reconnection.
- Interrupted media upload.
- Concurrent memory changes.
- Cursor pagination.
- Retry after server errors.

### AI tests

- No consent means rejection.
- No budget means rejection.
- Reservation conflicts cannot overspend.
- Failed AI requests reconcile safely.
- Provider errors do not leak sensitive content.
- Mock responses allow offline automated tests.

Never require real Sarvam credits for the normal test suite.

---

# 20. ENVIRONMENT AND DEPLOYMENT

Create a documented `.env.example`.

Include placeholders for:

- Environment name.
- Database URL.
- Database migration URL.
- Supabase project URL.
- Supabase JWT verification configuration.
- Application session secret.
- Cookie configuration.
- Cloudflare R2 account information.
- R2 access credentials.
- Sarvam API key.
- Sarvam configuration.
- Frontend allowed origins.
- Application base URL.

Never write real credentials into source control.

### Database

- Use pooled connections for normal backend requests.
- Configure a separate migration connection.
- Avoid connection creation per query.
- Ensure safe connection cleanup.
- Handle transient connection failures.

### Production readiness

Prepare:

- Dockerfile.
- Health endpoint.
- Readiness endpoint.
- Graceful shutdown.
- Structured logging.
- Migration workflow.
- Deployment documentation.
- Backup and restore procedure.

Do not claim backup or recovery is configured until tested.

---

# 21. IMPLEMENTATION ROADMAP

Do not attempt to build every module simultaneously.

Build in the following order.

## M0 — Repository and engineering foundation

- Inspect frontend.
- Establish backend architecture.
- Create repository structure.
- Configure FastAPI.
- Configure PostgreSQL.
- Configure SQLAlchemy.
- Set up Alembic.
- Add health checks.
- Add automated tests.
- Document architecture.

Deliverable: stable backend foundation.

## M1 — Authentication and family management

- Supabase Auth integration.
- Secure application session handling.
- User profile.
- Family creation.
- Family invitations.
- Membership roles.
- Permission enforcement.

Deliverable: users can securely create and join family spaces.

## M2 — Devices and cryptographic support

- Device registration.
- Device revocation.
- Public key metadata.
- Protocol-compatible key-package storage.
- Conversation membership foundations.

Deliverable: secure identity and device foundation.

## M3 — Messaging

- Conversation APIs.
- Encrypted message envelopes.
- Message persistence.
- Delivery acknowledgements.
- Pagination.
- WebSocket notifications.

Deliverable: backend supports authorized encrypted messaging.

## M4 — Offline synchronization

- Durable operation receipts.
- Incremental sync.
- Cursor handling.
- Idempotency.
- Versioning.
- Conflict responses.

Deliverable: offline clients can synchronize reliably.

## M5 — Media and memories

- Cloudflare R2 integration.
- Encrypted attachment workflow.
- Family memory APIs.
- Media access control.
- Memory timelines.
- Activity APIs.

Deliverable: family memory storage and retrieval foundation.

## M6 — Sarvam AI Gateway

- Provider adapter.
- Saaras V4 transcription.
- Consent validation.
- Budget reservations.
- Usage accounting.
- Rate limiting.
- Error handling.

Deliverable: one verified working Sarvam integration.

## M7 — Calls

- WebSocket signaling.
- Call lifecycle.
- Participant authorization.
- TURN/SFU integration planning.
- E2EE media design.

Deliverable: signaling foundation, followed by validated calling functionality.

## M8 — Hardening

- Security tests.
- Performance profiling.
- Query optimization.
- Migration testing.
- Monitoring.
- Deployment documentation.
- Backup and recovery validation.

Deliverable: production-readiness assessment.

---

# 22. DEVELOPMENT RULES

Follow these rules throughout implementation:

1. Inspect the existing repository before changing files.
2. Preserve working frontend interfaces.
3. Do not rewrite working code without a reason.
4. Implement small, verifiable stages.
5. Do not create fake integrations.
6. Do not invent external API endpoints.
7. Consult current official documentation for external services.
8. Never hardcode secrets.
9. Do not implement homemade cryptography.
10. Do not store plaintext private messages.
11. Do not make AI calls without explicit user consent.
12. Never exceed the configured Sarvam budget.
13. Do not lose pending offline operations.
14. Do not introduce unnecessary infrastructure.
15. Run tests after every significant implementation stage.
16. Document architectural decisions and trade-offs.
17. Report incomplete functionality honestly.
18. Avoid declaring security or production readiness without evidence.

If a technical detail is uncertain, investigate it using official documentation and produce a clear engineering decision.

Do not quietly make risky assumptions.

---

# 23. REQUIRED DOCUMENTATION

Create the following documents:

- `docs/ARCHITECTURE.md`
- `docs/DATABASE_SCHEMA.md`
- `docs/API_SPECIFICATION.md`
- `docs/AUTHENTICATION.md`
- `docs/AUTHORIZATION.md`
- `docs/SECURITY_ARCHITECTURE.md`
- `docs/THREAT_MODEL.md`
- `docs/CRYPTOGRAPHY_BOUNDARIES.md`
- `docs/OFFLINE_SYNCHRONIZATION.md`
- `docs/MEDIA_STORAGE.md`
- `docs/SARVAM_AI_GATEWAY.md`
- `docs/AI_BUDGET_POLICY.md`
- `docs/DEPLOYMENT.md`
- `docs/TESTING_STRATEGY.md`
- `docs/DECISIONS.md`

Documentation must reflect the actual implemented system, not an imagined future implementation.

---

# FINAL EXPECTATION

We are not building an ordinary chat backend.

We are building the foundation of a secure, intelligent and offline-first family ecosystem.

The system must be:

- Secure by architecture.
- Modular by design.
- Efficient in resource consumption.
- Reliable under unreliable networks.
- Cost-conscious.
- API-first.
- Easy to extend.
- Compatible with the existing frontend.
- Prepared for the long-term product vision.

Start by inspecting the existing project.

Then create a concise implementation plan identifying the current repository state, integration points, dependencies, risks and first milestone.

Proceed to implement M0 and continue through the milestones in a controlled manner.

Do not merely provide a plan and stop.

**Build, test, document and verify the actual backend.**

The quality of the engineering matters more than the quantity of generated code.

# Browser integration

Development OpenAPI at /openapi.json and /docs defines HTTP models. Prefix all product paths with /api/v1. Use same-origin fetch with credentials. Mutations require an allowed Origin and X-Apnaa set to 1. The server returns JSON errors such as {"error":"stale"} and an X-Request-ID header. Handle 401 by refreshing or signing in, 403/404 by clearing inaccessible views, 409 by reconciling state, 422 by correcting input and 429/503 with backoff. Retry only idempotent requests automatically.

```ts
import { apnaaApi } from '@/services/apnaaApi';
const user = await apnaaApi.me();
const families = await apnaaApi.families();
if (families.length) await apnaaApi.members(families[0].id);
```

| Flow | Calls |
|---|---|
| Identity | POST /auth/session/exchange with access_token, GET /auth/me with optional include_families, PATCH /auth/me, POST /auth/logout, POST /auth/sessions/revoke with provider access_token |
| Notifications | GET /push/status, POST /push/subscribe, /push/unsubscribe or /push/reminders with cadence off, weekly, twice or daily. Worker-only POST /push/reminders/dispatch requires the shared bearer secret. |
| Home | POST /families with {"name":"Home"}, GET /families, GET or PATCH /families/{fid} |
| Membership | GET /families/{fid}/members, PATCH or DELETE a member by appended user UUID. POST /families/{fid}/invitations with recipient UUID. GET /invitations then POST /invitations/{id}/accept, /reject or /revoke. |
| Shared invitations | POST /sharing/homes/{fid}/links issues one code and its corresponding link and QR. POST /sharing/open exchanges the link fragment for a one-use sign-in receipt. POST /sharing/preview consumes the receipt, code or original token under authentication. POST /sharing/links/{id}/request submits the session-bound proof once. |
| Devices | POST /devices/register with name, platform and public_identity. GET /devices. PATCH /devices/{id}. POST /devices/{id}/revoke or /key-packages. GET /families/{fid}/devices/{uid}. POST /families/{fid}/devices/{did}/claim. |
| Chat | POST /conversations with kind, family_id and participant_ids including self. GET /conversations?family_id=… . PATCH /conversations/{id}?archived=true. GET or POST /conversations/{id}/messages. GET or POST /messages/{id}/receipts. |
| Shared entries | GET or POST /families/{fid}/{section}. Use memories, activities, events or roots. GET, PATCH or DELETE /{section}/{id}. GET /activity-templates. GET or POST /activities/{id}/responses and POST /activities/{id}/complete. |
| AI Gateway | POST /ai/transcribe, POST /ai/translate, POST /ai/summarize (each requires bound device, operation_id, consent_id and share_with_sarvam=true). |
| Calls | POST /calls with conversation_id and mode voice or video. GET /calls/{id}. POST /calls/{id}/accept, /reject or /end. |

A draft includes kind, day (ISO date), protocol, ciphertext and optional attachment_ids. Pass the current version when editing. Timeline pages use before equal to the last entry UUID. Category values mirror domain.ts. Keep tags, titles, stories, prompts, locations and excerpts in the client ciphertext. The server returns minimal profiles. Derive display fields locally. An authorization role cannot supply elder or guardian labels. Keep persisted, delivered and read states distinct.

WSS /api/v1/ws emits sync hints, heartbeat and call events with id and state. Reconnect with jitter and pull after reconnect. For active calls both participants open /api/v1/calls/{id}/signaling. After ready, relay JSON with type offer, answer or ice and data as a string up to 32,000 characters. Caller creates the offer. One socket per participant. Invitations expire after one minute, accepted calls after three hours. The server does not relay audio or video.


# Apnaa 🏡

**A digital home for families across generations and languages.**  
Sarvam AI Hackathon 2026 · [Open the demo](https://apnaa.doshic21.workers.dev/) · [Run locally](#run-locally) · [Backend guide](backend/README.md)

A photo shows who came to Diwali dinner. A voice recording tells you why everyone was laughing.

Apnaa brings family photos, voice stories, conversations and plans into one space. Its Sarvam integration explores how relatives can share a story in the language they speak most comfortably and let others read it in theirs.

> [!IMPORTANT]
> **Use sample data only.** The prototype includes demo screens, and the demo encryption adapter returns plaintext. Client encryption, live provider integration and call security still need verification before families use the app for private content.

## Judge demo

Open [`/demo`](https://apnaa.doshic21.workers.dev/demo) or choose **Explore demo** on the sign-in screen. Choose Aarav, Aaji or Diya. Each is a browser-local demo account with no email or password. Production authentication is separate.

1. As Aarav, open Activities and ask a question. Send a message to Aaji in Chats.
2. Open Menu and choose **Switch demo profile**. As Aaji, reply to Aarav and add a recipe in Our Roots.
3. Switch to Diya to see the family answers, RSVP in Together or call Aaji. Tap **Translate** to hear the current Marathi line again in English and see both captions.

All three accounts share one sample household per browser profile. Use fictional content. Demo edits and uploads remain on the device after exit. **Reset demo family** clears this sample household. The family and its presence are simulated. Interactive calls use live Sarvam services only after you grant microphone access. Real invitations, push delivery and cross-device communication require signed-in accounts.

Choose **Guided call** for a free six-line story with playback controls and no microphone. Choose **Allow mic & start AI call** to speak with the selected character. In a group the first relative answers in interactive mode. The greeting is bundled, then Sarvam generates up to five short replies. **Translate** switches Marathi replies to English. The app falls back to the guided call when the live service is unavailable.

The microphone only listens in interactive mode. Muting, minimizing or hiding the tab stops sending speech. Video calls show an illustrated speaker. **Camera on** opens a local preview that never goes to Sarvam. Voice calls show initials. See the [demo limits and deployment steps](backend/docs/AI_BUDGET_POLICY.md#interactive-demo-calls).

The bundled MP3s use Sarvam Bulbul v3 with two voices. Sarvam Translate v1 supplied the English script, with a wording correction for the courtyard scene. Playback uses no API credits. To generate new dialogue, use new line IDs in `backend/scripts/render_demo_calls.py`, set `SARVAM_KEY` privately and run the script with the backend environment. This step spends credits only on missing translations and audio. Then run `node scripts/demo-levels.mjs` in `frontend` with `CHROMIUM_PATH` set to a Chromium executable to regenerate the mouth timing.

For live accounts, configure `FAMILY_CONTENT_KEYS` on the backend before the frontend rollout.

See the [Apnaa backend setup and verification guide](backend/README.md).

## Explore Apnaa

On the [sign-in page](https://apnaa.doshic21.workers.dev/login), use the preview arrows to tour four parts of the app without an account.

| Feature | A moment in Apnaa |
| --- | --- |
| Daily question | Ask which childhood dish everyone remembers and compare answers across generations. |
| Family album | Pair photos from Diwali with a grandparent’s account of the evening. |
| Video calls | Meet for Sunday chai from different cities. |
| Family calendar | Share the date and time of a birthday lunch. |

## Sarvam products used

Imagine a grandmother telling a story in Gujarati and a grandchild who reads English more easily. Apnaa can transcribe the voice note, translate it and optionally read the translation aloud. The backend also supports live call captions and conversation summaries.

| Operation | Model | Scope |
| --- | --- | --- |
| Speech to text | Saaras (`saaras:v4`) | Transcribe voice notes and stream captions during calls. The standalone transcription route accepts clips up to 30 seconds in Hindi, English, Gujarati, Marathi or Tamil. |
| Translation | `sarvam-translate:v1` or `mayura:v1` | Up to 2,000 or 1,000 characters respectively |
| Text to speech | Bulbul (`bulbul:v3`) | Read a translated voice note or call caption aloud. |
| Chat Completions | `sarvam-105b` | Summarise memories or conversations up to 8,000 input characters |

See the [voice and call implementation](backend/app/speech.py) and [text and transcription routes](backend/app/ai.py).

Live requests are disabled by default. Keep `SARVAM_KEY` on the server. Before enabling an operation, review [credit limits](backend/docs/AI_BUDGET_POLICY.md), confirm billing and obtain consent for any content sent to Sarvam. See the [AI gateway guide](backend/docs/SARVAM_AI_GATEWAY.md) for request formats and verification.

## Run locally

**For a quick demo, complete step 1 only.** No API keys, passwords or Docker services are required for the sample family.

### 1. Start the sample family

Use Git, a recent Node.js LTS release and npm. The sample preview works without provider credentials. These commands assume a fresh checkout.

```sh
git clone https://github.com/SoldierBoyJd/SarvamHackathon2026.git
cd SarvamHackathon2026/frontend
npm ci
cp .env.example .env
npm run dev
```

In PowerShell, use `Copy-Item .env.example .env` for the copy step. Leave `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` blank for the sample family. Open the URL printed by Vite, usually [localhost:5173](http://localhost:5173).

### 2. Start the API (optional)

For backend development, install Docker with Compose and open a second terminal at the repository root.

```sh
cd backend
cp .env.example .env
```

Edit `backend/.env` before starting the services.

- Set `POSTGRES_PASSWORD` and `SESSION_SECRET` to different random URL-safe values. To generate each value, run `python -c "import secrets; print(secrets.token_urlsafe(48))"` separately.
- Replace `REPLACE` in both `DATABASE_URL` and `MIGRATION_URL` with the database password. Compose uses its internal database hostname for the API container.
- Match `ORIGINS` to the exact Vite origin. Set `COOKIE_SECURE=false` only for local HTTP on loopback.

```sh
docker compose up -d --wait postgres redis
docker compose run --rm api alembic upgrade head
docker compose up api
```

Check [health](http://127.0.0.1:8000/health), [readiness](http://127.0.0.1:8000/ready) and [interactive API docs](http://127.0.0.1:8000/docs). Vite forwards HTTP and WebSocket requests under `/api/v1` to port 8000. Starting the API alone leaves the sample family enabled.

### 3. Configure optional services

Use the [frontend template](frontend/.env.example) and [backend template](backend/.env.example) as references. Keep local environment files out of Git. Values prefixed with `VITE_` are visible in the browser.

| Service | Configuration |
| --- | --- |
| Supabase Auth | Set both frontend Supabase values and the matching backend `SUPABASE_URL`. Enable `VITE_SUPABASE_GOOGLE_ENABLED` only after configuring Google in Supabase. |
| Cloudflare R2 | Set `R2_ACCOUNT`, `R2_BUCKET`, `R2_ACCESS` and `R2_SECRET` on the backend for media storage. |
| Sarvam AI | Set `SARVAM_KEY` and review the relevant `MAX_MILLI_PER_*` limits. Zero keeps an operation disabled. |
| WebRTC relay and Web Push | Configure `CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN` and the `VAPID_*` settings as needed. See [calls and push](backend/docs/CALLS_AND_PUSH.md). |

## Architecture

```mermaid
flowchart TD
    UI[React web app] -->|Sample family| Local[Demo data and Dexie]
    UI -->|API requests| Proxy[Vite proxy or Cloudflare Worker]
    Proxy --> API[FastAPI and Uvicorn]
    API -->|SQLAlchemy and asyncpg| DB[(PostgreSQL)]
    API --> Cache[Redis]
    API -->|Optional AI requests| AI[Sarvam AI]
    UI -->|Media transfers| R2[Cloudflare R2]
```

- [Frontend](frontend/src) uses React 19, TypeScript, Vite, Tailwind CSS, TanStack Query and Zustand. Dexie provides local IndexedDB storage.
- [Backend](backend/app) uses Python 3.14 and FastAPI. [Alembic migrations](backend/migrations) manage the PostgreSQL schema.
- [Runtime architecture](backend/docs/ARCHITECTURE.md) uses one API worker because call signalling and notification queues live in process memory.

## Keep credentials out of Git

Store private keys, API tokens and passwords in local backend environment variables or your hosting provider’s secret settings. Commit only placeholder values in the example files. Never put a Sarvam key or database password in a browser build.

Before publishing, run these checks from the repository root with [Gitleaks](https://github.com/gitleaks/gitleaks) installed.

```sh
git check-ignore frontend/.env backend/.env
gitleaks dir --redact .
gitleaks git --redact --log-opts="--all" .
```

The first command should list both local files. The other commands scan the working tree and locally available Git history. Review any findings before pushing. If a real credential was committed, revoke or rotate it immediately.

## Verify changes

From `frontend/`, run the type checker, unit tests and production build.

```sh
npm run typecheck
npm test
npm run build
```

The [package scripts](frontend/package.json) include browser checks for calls, translation, memories and mobile performance. For backend tests, use a separate migrated database and follow the [testing guide](backend/docs/TESTING_STRATEGY.md).

When [reporting a bug](https://github.com/SoldierBoyJd/SarvamHackathon2026/issues), include your browser, device, reproduction steps and expected result. Use sample data in screenshots.

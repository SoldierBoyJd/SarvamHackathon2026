# Apnaa backend

Python 3.14, FastAPI, SQLAlchemy 2, asyncpg and Alembic. Run commands from backend. The browser demo at `/demo` runs independently of this service.

## Family content and deployment

Before deploying the updated frontend, set **FAMILY_CONTENT_KEYS** on the backend. Generate a dedicated key once in a private terminal with the backend virtual environment active.

```sh
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Save the output as a Render secret and keep a secure backup separate from database backups. Use the same value on all backend instances. Never commit this value or put it in a frontend variable. To rotate, prepend a fresh key followed by a comma and the previous keys. Keep the previous keys for previously written content and backups. Losing them can make shared records unreadable. The server rejects shared requests if it cannot encrypt or decrypt the data.

Deploy the backend first, then the frontend. No new SQL migration is required for this change. The existing text columns accept both the old encrypted envelopes and the tagged server-encrypted format. Once new content has been written, keep a backend that understands both formats.

* Family members can read activity text and text replies, events and RSVPs, recipes, traditions, courtyard preferences and Roots questions through the server. These fields use authenticated server-side encryption at rest. Family access checks apply to reads and writes.
* The client retains end-to-end encryption for private messages, memories, attachments, tree details, origins, personal stories and milestones in Roots. A photo or voice reply can have a shared caption and a separate client-encrypted media payload.
* Existing encrypted records remain available to devices with keys. To recover old activity text, its author opens Activities on a device that can read it, expands **Recover older questions and answers**, reviews the items and chooses **Recover selected text**. This adds a server-readable copy and keeps the original encrypted envelope, IDs, revision and replies. Each author controls their own text. Unreadable items are skipped. Other older encrypted items keep their original format until edited.

## Local setup

1. Copy .env.example to .env. Generate independent URL-safe values for POSTGRES_PASSWORD and SESSION_SECRET with python -c "import secrets; print(secrets.token_urlsafe(48))". Substitute the database password into both local URLs. Use COOKIE_SECURE=false only for HTTP loopback development.
2. Start PostgreSQL with docker compose up -d --wait postgres or provide local PostgreSQL URLs. The Compose API service overrides both URLs to use its local database.
3. In PowerShell run

```powershell
if (!(Test-Path .\.venv\Scripts\python.exe)) { python -m venv .venv }
.\.venv\Scripts\python.exe -m ensurepip --upgrade
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --no-access-log --ws-max-size 65536 --ws-max-queue 8
```

Visit /health, /ready and /docs. Alternatively run docker compose run --rm api alembic upgrade head then docker compose up api. Use one worker. The frontend Vite server forwards /api/v1 to loopback port 8000.

Use the project interpreter explicitly on Windows to avoid global package conflicts and PATH issues. Local migrations use .env or process variables. To check an existing production database using backend/.env.production, run the following from backend.

```powershell
.\.venv\Scripts\python.exe -m alembic -x env=production current
.\.venv\Scripts\python.exe -m alembic heads
```

Only when intentionally applying reviewed production migrations, replace `current` with `upgrade head`. Keep .env.production private. ORIGINS accepts one exact URL or a JSON list of allowed origins.

4. Configure Supabase before exchanging identity tokens. Storage and transcription remain unavailable until separately configured. Run the [test suite](docs/TESTING_STRATEGY.md) against a separate migrated database.

## Reading order

- [Architecture](docs/ARCHITECTURE.md), [decisions](docs/DECISIONS.md), [database](docs/DATABASE_SCHEMA.md)
- [API and frontend](docs/API_SPECIFICATION.md), [authentication](docs/AUTHENTICATION.md), [authorization](docs/AUTHORIZATION.md)
- [Security](docs/SECURITY_ARCHITECTURE.md), [threats](docs/THREAT_MODEL.md), [crypto](docs/CRYPTOGRAPHY_BOUNDARIES.md)
- [Sync](docs/OFFLINE_SYNCHRONIZATION.md), [media](docs/MEDIA_STORAGE.md)
- [Sarvam](docs/SARVAM_AI_GATEWAY.md), [credit controls](docs/AI_BUDGET_POLICY.md)
- [Deployment and recovery](docs/DEPLOYMENT.md)

## Release gates

Live provider interoperability, reviewed client encryption, device key verification, end-user consent UX, WebRTC connectivity and media security, backup restoration and representative load tests are outstanding. Do not enable private production use yet.

See [Calls and Web Push](docs/CALLS_AND_PUSH.md) for deployment settings and browser verification.

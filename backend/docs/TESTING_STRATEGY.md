# Verification

Install requirements-dev.txt. Run python -m pytest -q for isolated checks. Database cases skip unless TEST_DATABASE_URL is set. Tests insert records and must use a disposable database. Set DATABASE_URL, MIGRATION_URL and TEST_DATABASE_URL to its asyncpg URL and set a random SESSION_SECRET. Run alembic upgrade head, alembic check and python -m pytest -q. Run ruff check app tests migrations scripts and npm.cmd run build from frontend.

Local evidence on Python 3.14 and PostgreSQL 19 includes 15 passing tests. An empty database completed upgrade head, downgrade base and re-upgrade, followed by a clean Alembic comparison. Downgrade destroys data. Use only a disposable database. A small EXPLAIN ANALYZE of the message join used family sequence, receipt and membership indexes. It is insufficient to predict production throughput.

Tests cover local signed JWTs, invalid issuer and key, cookie rotation, CSRF, input redaction, family removal, invitation decisions, revoked devices, key package consumption, concurrent duplicate push, cursor pages, delivery monotonicity, concurrent edits, activity closure, R2 signature scope, simulated HEAD errors, AI consent and budget races, simulated provider errors, multipart construction, WebSocket denial, notification revocation and ICE relay after acceptance. The family fixtures replace the identity verifier. No normal test needs live credits.

Outstanding checks include real SDK redirects, recovery and refresh, IndexedDB quotas and interrupted multi-object uploads in browsers, hosted Neon pooling, private R2, consented Sarvam smoke, browser WebRTC/TURN across NAT, failure recovery, load tests and third-party security review.


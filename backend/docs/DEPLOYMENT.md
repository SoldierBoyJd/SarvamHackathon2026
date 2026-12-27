# Runbook and release assessment

Deploy a conventional single-worker Python service behind Cloudflare. Forward /api/v1 including WebSocket upgrades on the same browser origin. Disable caching, request logging and body tracing there. Serve the built Vite frontend separately. Use a managed secret store. Set ENVIRONMENT=production, COOKIE_SECURE=true, BASE_URL and SUPABASE_URL to HTTPS origins, ORIGINS to an exact JSON list and SESSION_SECRET to at least 32 random characters. Rotating the secret invalidates cookie lookups.

Use postgresql+asyncpg URLs with ?ssl=verify-full. Use the [Neon pooled hostname](https://neon.com/docs/connect/connection-pooling) for DATABASE_URL and the direct hostname for MIGRATION_URL in the migration job. Separate runtime DML permissions from migration DDL. Verify TLS roots, asyncpg prepared statement behavior and transaction pooling in staging. The application pool holds five connections plus three overflow, pre-pings on checkout and returns transient failures as 503. Never blindly retry non-idempotent writes.

Take a recovery point before changes. Review alembic history and migration SQL in staging. Run alembic upgrade head once, then alembic check. Start the image with its default non-root command. /health checks the process. /ready probes the migrated session column. Readiness does not check external providers. Verify deployed revision separately. Drain traffic on shutdown and allow time for in-flight calls. Monitor status counts, durations, 429 and 503 rates, pool pressure, notification drops and unsettled reservations. No external monitoring is provisioned.

## Recovery drill still required

1. Establish a retention window and recovery objectives. Take an encrypted PostgreSQL custom-format dump from the direct endpoint using pg_dump -Fc with a protected service configuration. Back up private R2 ciphertext separately and retain a dated key inventory. Preserve Supabase identity mappings and configuration.
2. Restore into an isolated database with pg_restore --exit-on-error --no-owner. Restore objects to a private test bucket. Keep provider dispatch disabled. Compare schema version, row counts, role invariants, object sizes and sample client decryptions.
3. Reconcile provider charges newer than the snapshot. Invalidate restored sessions, reapply device and membership revocations, and force clients to reconcile ahead-of-server cursors. Verify authorization and recovery with test accounts before switching endpoints. Measure elapsed time and data loss. Client key recovery is separate.

Docker Compose configuration was parsed locally. The Docker daemon, hosted services, monitoring and backup restoration were not validated. Production approval remains pending.

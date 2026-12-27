# Apnaa family invitations

Apply the database migration before releasing the API and web client. From the backend directory, use the existing environment and run `alembic upgrade head` (revision `f542ae18d49c`). No family data is backfilled or deleted. Existing accounts can choose a handle in Settings. The next sign-in supplies a default handle if none exists.

Use the existing Supabase project. Set the frontend's public Supabase URL and `VITE_SUPABASE_PUBLISHABLE_KEY` and configure the backend for that same project. Allow the web origin's `/auth/callback` in Supabase. Serve the SPA on `/join` and forward `/api/v1/` including WebSocket upgrades. Keep the existing backend digest secret stable. Configure trusted proxy forwarding for client IP limits. With multiple instances use the existing shared Redis configuration for shared throttling. Without Redis limits are per process. Polling refreshes invitations even when a socket is unavailable.

## How joining works

- Owners and administrators open Family → Invite Family Member. A private link, six digits and a QR represent the same invitation. They expire after 24 hours. Save the card or share it immediately. Replacing an invitation closes its pending requests. The new code and link must be shared again.
- New users choose Join a family. Existing members use Family → Join & invitations. They can type the code, open the link, or select a QR photo. Keep the same browser tab through sign-in. If switching tabs or devices, open the invitation again. The link secret is in the URL fragment. Treat the link and card as private.
- The applicant checks the family name and inviter, then supplies a relationship. An owner or administrator verifies the person before approving under Requests. A single-person invitation closes on first approval. A gathering invitation stays active for additional approvals.
- Direct invitations go to existing accounts that enabled exact username or verified email lookup. The recipient accepts in Apnaa. Email lookup relies on an address confirmed by Supabase at session exchange. To revoke a hidden email invitation, enter the address again under Direct invite.
- Share, WhatsApp and Email use the sender's own apps. Apnaa sends no invitation email, SMS or paid provider request. Existing hosting, sign-in and recovery services retain their own quotas.

Run the backend tests against an isolated migrated PostgreSQL test database. Run `npm test` and `npm run build` in frontend. For a release check, use two real signed-in accounts in separate browsers. Verify each sharing method, request approval, rejection, revocation and family switching. Confirm that the non-member cannot read a home before acceptance or approval.

# Apnaa family invitations

Apply the database migration before releasing the API and web client. From the backend directory, use the existing environment and run `alembic upgrade head` (the original sharing tables were introduced by `f542ae18d49c`). No family data is backfilled or deleted. Existing accounts can choose a handle in Settings. The next sign-in supplies a default handle if none exists.

Use the existing Supabase project. Set the frontend's public Supabase URL and `VITE_SUPABASE_PUBLISHABLE_KEY` and configure the backend for that same project. Allow the web origin's `/auth/callback` in Supabase. Serve the SPA on `/join` and forward `/api/v1/` including WebSocket upgrades. Keep the existing backend digest secret stable. Configure trusted proxy forwarding for client IP limits. With multiple instances use the existing shared Redis configuration for shared throttling. Without Redis limits are per process. Deploy the backend and matching frontend together. Old clients that request reusable links will receive a validation error. The single-use changes use the existing tables.

## How joining works

- Owners and administrators can create an invitation under Family → Invite Family Member. Share it with one person. The private link, six digits and QR all represent the same pass. Unopened passes expire after 24 hours.
- Opening the link in Apnaa immediately reserves the pass, even before sign-in. The link secret is a URL fragment. A simple HTTP preview cannot claim it. Keep the original browser tab open through sign-in. The tab holds a one-time receipt until Apnaa displays the invitation. Entering a code or importing a QR in the app consumes the pass when preview succeeds.
- Once opened, the original link, code and QR stop working for everyone. The first visitor must finish the relationship form in the same session. If the visitor leaves before sending, ask the administrator to replace the invitation. A replacement closes the original request and needs to be shared again.
- Opening does not grant access. The administrator verifies the applicant under Requests and approves or declines by the original expiry. Declining never restores the pass. Older passes with prior applications cannot accept new ones. Direct account invitations continue to use the recipient's inbox.
- Direct invitations go to existing accounts that enabled exact username or verified email lookup. The recipient accepts in Apnaa. Email lookup relies on an address confirmed by Supabase at session exchange. To revoke a hidden email invitation, enter the address again under Direct invite.
- Share, WhatsApp and Email use the sender's own apps. Apnaa sends no invitation email, SMS or paid provider request. Existing hosting, sign-in and recovery services retain their own quotas.

Run the backend tests against an isolated migrated PostgreSQL test database. Run `npm test` and `npm run build` in frontend. For a release check, use two real signed-in accounts in separate browsers. Verify each sharing method, request approval, rejection, revocation and family switching. Confirm that the non-member cannot read a home before acceptance or approval.

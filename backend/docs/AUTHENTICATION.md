# Identity and sessions

## Opening the pages

Run `npm run dev` from `frontend` and open [Sign in](http://localhost:5173/login), [Create an account](http://localhost:5173/signup) or [Forgot password](http://localhost:5173/forgot-password). With both Supabase values blank, **Explore demo** opens the sample rooms for this tab. The preview does not register accounts, store passwords or send emails. Choose **Exit demo** in the menu or Settings to return to sign-in.

## Connecting accounts

1. Follow the [backend setup](../README.md). Use an asymmetric signing key in Supabase Auth. Set `SUPABASE_URL` to the project HTTPS origin and `JWT_AUDIENCE` to `authenticated`. Include the frontend origin in `ORIGINS`. The local Vite proxy expects the API on port 8000.
2. Enable email and password sign-in and configure email confirmation. Add `http://localhost:5173/auth/callback` and the corresponding deployed callback URL to the project's allowed redirects. Adjust the port to match Vite.
3. Copy [frontend/.env.example](../../frontend/.env.example) to `frontend/.env.local`. Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the same project. Never ship a service role key. To offer Google sign-in, configure the Google provider in Supabase and set `VITE_SUPABASE_GOOGLE_ENABLED=true`. Restart Vite or rebuild after changes.
4. Open confirmation and recovery links in the tab that requested them. If the email app opens a separate tab, copy the link from the email into the original tab. Verification needs the PKCE verifier stored in that tab. A recovery callback opens `/reset-password` without exchanging the recovery token for an application cookie.

## Session lifetime

Apnaa verifies a Supabase sign-in once, then issues a random HttpOnly, SameSite=Lax cookie with a **fixed 30-day deadline**. Production uses Secure and the `__Host-` prefix. A provider refresh cannot extend this deadline. Browser storage restrictions, clearing cookies, logout, recovery, device revocation and account changes can end access earlier. Provider tokens stay in memory. The PKCE verifier survives a same-tab redirect.

Run `alembic upgrade head` before deploying the backend. Revision `ef30d7b2c901` separates the provider expiry from the app expiry. An unexpired older cookie upgrades once on GET /auth/me, measured from its original issuance. Expired cookies require sign-in.

The [Supabase JWT guide](https://supabase.com/docs/guides/auth/jwts) describes the issuer and JWKS endpoint. Exchange checks the signature, issuer, audience, expiry, issue time, role, subject and session UUID. The database stores a keyed cookie digest and a token hash. Rotation requires the active cookie and a newer provider token from the same session.

Startup uses `GET /api/v1/auth/me?include_families=true` to fetch the profile, bound device ID and up to 50 families in a single query. Larger directories fall back to paging. Missing or malformed cookies do not check out a connection. Focus checks are throttled to five minutes. WebSocket authentication failures trigger a separate check. There is no session polling or long-lived authorization cache. Protected endpoints still verify session and device status.

A password reset submitted in Apnaa revokes the account’s app sessions and removes its push subscriptions before updating the password. This sign-out also happens if the provider rejects the new password. Revocations made directly in Supabase are not pushed to Apnaa. For immediate removal revoke the Apnaa devices or sessions as well. Otherwise the independent cookie can remain valid through its 30-day deadline.

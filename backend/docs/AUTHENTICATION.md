# Identity and sessions

## Opening the pages

Run `npm run dev` from `frontend` and open [Sign in](http://localhost:5173/login), [Create an account](http://localhost:5173/signup) or [Forgot password](http://localhost:5173/forgot-password). With both Supabase values blank, **Explore demo** opens the sample rooms for this tab. The preview does not register accounts, store passwords or send emails. Choose **Exit demo** in the menu or Settings to return to sign-in.

## Connecting accounts

1. Follow the [backend setup](../README.md). Use an asymmetric signing key in Supabase Auth. Set `SUPABASE_URL` to the project HTTPS origin and `JWT_AUDIENCE` to `authenticated`. Include the frontend origin in `ORIGINS`. The local Vite proxy expects the API on port 8000.
2. Enable email and password sign-in and configure email confirmation. Add `http://localhost:5173/auth/callback` and the corresponding deployed callback URL to the project's allowed redirects. Adjust the port to match Vite.
3. Copy [frontend/.env.example](../../frontend/.env.example) to `frontend/.env.local`. Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the same project. Never ship a service role key. To offer Google sign-in, configure the Google provider in Supabase and set `VITE_SUPABASE_GOOGLE_ENABLED=true`. Restart Vite or rebuild after changes.
4. Open confirmation and recovery links in the tab that requested them. If the email app opens a separate tab, copy the link from the email into the original tab. Verification needs the PKCE verifier stored in that tab. A recovery callback opens `/reset-password` without exchanging the recovery token for an application cookie.

The rooms still use sample data even with live accounts. Keep private family content out of the demo.

## Session lifetime

`AuthProvider` initializes the Supabase client, exchanges sign-in and refresh tokens with the API, and restores an existing session through `/api/v1/auth/me`. Provider tokens stay in memory. A reload may require sign-in again at cookie expiry. Sign out from the menu or Settings to revoke the current app cookie and end the local provider session.

The [Supabase JWT guide](https://supabase.com/docs/guides/auth/jwts) defines the issuer and JWKS location. The backend accepts ES256 and RS256, checks signature, issuer, audience, expiry, issue time, role, subject and session UUID, and excludes anonymous identities. JWKS is cached for five minutes per process. Only a later expiry for the same active provider session rotates the random cookie. The database holds its keyed digest and a token hash. The cookie expires with the access token, is HttpOnly, SameSite=Lax and uses Secure and the __Host- prefix by default.

Provider-side revocation outside Apnaa is not pushed into the application. Short access token lifetimes bound this gap. Account deletion and forced logout across every provider session need integration work. See [registration](https://supabase.com/docs/reference/javascript/auth-signup) and [password recovery](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail).

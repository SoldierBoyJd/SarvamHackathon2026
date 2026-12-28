# Calls, message notifications and family reminders

## Deployment

1. Install the updated backend requirements. Run `alembic upgrade head` using the direct migration connection. Revision `cc51b6e21f90` joins the previous push and family key branches, including databases that already ran one of them.
2. Use a single backend worker for the in-memory signaling and notification registries. Forward WebSocket upgrades and cookies on /api/v1. Configure working TURN credentials for clients on restrictive networks. Ensure the service is awake for latency-sensitive calls. Cold starts outside the process still add time.
3. Keep an existing VAPID pair if the site already has one. Otherwise run `python -m scripts.push_keys` once from backend. The script creates the ignored file `.env.push.local` and refuses to overwrite it. Copy VAPID_PRIVATE_KEY and VAPID_PUBLIC_KEY from there into the backend secret manager or local .env. Set VAPID_SUBJECT to a monitored mailto address or an HTTPS contact page. The generated file is not loaded automatically. Never set a private key in Vite. Keep the key pair stable between deployments.
4. Deploy the backend before the matching frontend. Serve /sw.js as JavaScript from the HTTPS app origin. Refresh existing clients. A signed-in user chooses Settings → Message notifications → Turn on and grants browser permission. For iOS, open the installed Home Screen web app. A fresh sign-in creates a new device binding and requires opting in again.

## Optional family reminders

1. Apply revision `ef30d7b2c901` with `alembic upgrade head` from `backend`. Keep the existing Web Push keys and configure the allowed frontend origin in Render.
2. Generate an independent secret locally with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Save the same value as `REMINDER_SECRET` in Render and in the Cloudflare Worker secret settings. Never add it to a Vite variable, source control or the public assets. Set `REMINDER_ORIGIN` on the Worker if the frontend origin differs from `https://apnaa.doshic21.workers.dev`.
3. Deploy the updated API and Worker. The prebuilt bundle uses the same `worker.ts` as local development. In Cloudflare add a [Cron Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/) for `0 13 * * *` (13:00 UTC, 6:30 pm India time). Verify the trigger and secret bindings after deployment. No external scheduling service is needed.
4. In Settings turn on message notifications for the device. Under **A little time for family**, choose every Sunday, Wednesday and Sunday, or every day. Reminders start off, including after resubscribing. Select Off to keep message alerts alone.

The Worker sends a single authenticated POST each day. One SQL update claims eligible subscriptions, excluding revoked devices and expired sessions, before sending. A repeated trigger cannot claim the same device twice that day. Delivery is best effort. Failed attempts are skipped for the rest of the day. The payload holds a card number only. The service worker picks a local prompt and opens the appropriate room. Family content and Sarvam are never used to generate these prompts.

## Calendar handoff

In Together or on a dated tradition or birthday in Our Roots, expand **Add to calendar**. Google Calendar opens an event editor when explicitly selected. Apple Calendar downloads a local iCalendar file for import. Review the title, time, place and repeats before saving to a personal calendar. Notes, attendees and recordings are excluded. Imports are independent copies. Subsequent edits in Apnaa do not propagate. New gatherings preserve their start instant and duration. Older entries without an exact instant export as all-day events.

## Behavior

The application sends a message WebSocket event after commit and a generic sync event to the sender. Receipts only request a refresh. The visible tab shows an in-app alert outside the selected thread. Push delivery is separate, best effort and opt-in. Devices must have an unexpired, unrevoked application session and current conversation membership. The server sends encrypted message and conversation identifiers, never message text or the sender's name. Selecting the notification focuses Apnaa or opens the conversation. The account must have the appropriate family selected.

Push subscriptions are restricted to recognized browser push services. Requests do not follow redirects. Delivery failures cannot roll back messages. HTTP 404 and 410 retire stale subscriptions. Logout and device revocation delete subscriptions. Monitor message_push_failed and message_push_unavailable without recording subscription endpoints. If the push service is unconfigured, WebSocket updates still work.

The client requests /calls/ice while capturing local media. It passes include_ice=false on subsequent call requests to avoid repeated relay allocation. Only the offerer creates WebRTC transceivers. The answerer binds local tracks to the received offer before creating an answer. Both peers negotiate audio and video directions so camera changes can use replaceTrack. The signaling server checks both active sessions, devices, seats and conversation memberships for each forwarded frame.

## Verification

For database compute limits, use /health for frequent liveness checks. /ready opens a database connection and should only run when a database readiness check is needed. Check any external uptime monitors too. The notification WebSocket sends idle heartbeats without querying PostgreSQL. Keep the signaling service on a single worker while its registry is in memory.

An established direct call relies on the authenticated signaling heartbeat. Ringing, disconnected signaling and group roster recovery retain HTTP checks. Calls and notes never open a translation stream automatically. See [translation settings](AI_BUDGET_POLICY.md#call-and-voice-note-translation).

For a full local signaling test, set CHROMIUM_PATH to the installed Chromium executable, configure TEST_DATABASE_URL for a disposable migrated PostgreSQL database and install frontend dependencies. From backend run `python -m pytest tests/test_call_browser.py -s`. This runs two separate browser contexts through Uvicorn with simulated audio and generated video. It drops the first offer or answer, tests simultaneous hang-ups and suppresses one end event to exercise HTTP recovery.

After a call closes, authorized status reads and repeated hang-ups return HTTP 200 with the final state and no relay credentials. A participant who departed an ongoing group gets `left`. Acceptance of an expired call and device ownership conflicts still return 409. A stalled setup retries signaling or ICE negotiation within the existing call deadline.

For cross-network calls, check that the backend has CF_TURN_KEY_ID and CF_TURN_API_TOKEN configured together or a working coturn configuration. Check /api/v1/calls/ice from an authenticated device for a turn: or turns: URL. Never copy or log the returned credentials. A STUN-only response cannot provide a relay. Cloudflare credential failures log turn_credentials_unavailable. See the [Cloudflare TURN guide](https://developers.cloudflare.com/realtime/turn/generate-credentials/).

Run `python -m pytest -q` with a migrated disposable TEST_DATABASE_URL. Web Push tests intercept network delivery after payload encryption and signing. In frontend run `npm test`, `npm run build` and `npm run test:calls` with CHROMIUM_PATH set to a local Edge or Chrome executable. The browser test uses an in-memory signaling channel, synthetic tones and canvas frames. It measures time to receive media in both directions, excluding user permission time, hosted signaling and TURN.

For staging, test two different devices and networks in both call directions, verify voice-only calls and camera upgrades, then end from either device. Check call history and the ended notice. With a signed-in recipient who opted into notifications, close the tab, send a message, and check that the generic notification opens the thread. Repeat after disabling alerts. No live push service or externally hosted call was exercised by the local suite.

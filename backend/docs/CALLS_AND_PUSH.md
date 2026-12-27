# Calls and message notifications

## Deployment

1. Install the updated backend requirements. Run `alembic upgrade head` using the direct migration connection. Revision `cc51b6e21f90` joins the previous push and family key branches, including databases that already ran one of them.
2. Use a single backend worker for the in-memory signaling and notification registries. Forward WebSocket upgrades and cookies on /api/v1. Configure working TURN credentials for clients on restrictive networks. Ensure the service is awake for latency-sensitive calls. Cold starts outside the process still add time.
3. Keep an existing VAPID pair if the site already has one. Otherwise run `python -m scripts.push_keys` once from backend. The script creates the ignored file `.env.push.local` and refuses to overwrite it. Copy VAPID_PRIVATE_KEY and VAPID_PUBLIC_KEY from there into the backend secret manager or local .env. Set VAPID_SUBJECT to a monitored mailto address or an HTTPS contact page. The generated file is not loaded automatically. Never set a private key in Vite. Keep the key pair stable between deployments.
4. Deploy the backend before the matching frontend. Serve /sw.js as JavaScript from the HTTPS app origin. Refresh existing clients. A signed-in user chooses Settings → Message notifications → Turn on and grants browser permission. For iOS, open the installed Home Screen web app. A fresh sign-in creates a new device binding and requires opting in again.

## Behavior

The application sends a message WebSocket event after commit and a generic sync event to the sender. Receipts only request a refresh. The visible tab shows an in-app alert outside the selected thread. Push delivery is separate, best effort and opt-in. Devices must have an unexpired, unrevoked application session and current conversation membership. The server sends encrypted message and conversation identifiers, never message text or the sender's name. Selecting the notification focuses Apnaa or opens the conversation. The account must have the appropriate family selected.

Push subscriptions are restricted to recognized browser push services. Requests do not follow redirects. Delivery failures cannot roll back messages. HTTP 404 and 410 retire stale subscriptions. Logout and device revocation delete subscriptions. Monitor message_push_failed and message_push_unavailable without recording subscription endpoints. If the push service is unconfigured, WebSocket updates still work.

The client requests /calls/ice while capturing local media. It passes include_ice=false on subsequent call requests to avoid repeated relay allocation. Only the offerer creates WebRTC transceivers. The answerer binds local tracks to the received offer before creating an answer. Both peers negotiate audio and video directions so camera changes can use replaceTrack. The signaling server checks both active sessions, devices, seats and conversation memberships for each forwarded frame.

## Verification

Run `python -m pytest -q` with a migrated disposable TEST_DATABASE_URL. Web Push tests intercept network delivery after payload encryption and signing. In frontend run `npm test`, `npm run build` and `npm run test:calls` with CHROMIUM_PATH set to a local Edge or Chrome executable. The browser test uses an in-memory signaling channel, synthetic tones and canvas frames. It measures time to receive media in both directions, excluding user permission time, hosted signaling and TURN.

For staging, test two different devices and networks in both call directions, verify voice-only calls and camera upgrades, then end from either device. Check call history and the ended notice. With a signed-in recipient who opted into notifications, close the tab, send a message, and check that the generic notification opens the thread. Repeat after disabling alerts. No live push service or externally hosted call was exercised by the local suite.

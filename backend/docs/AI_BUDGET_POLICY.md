# Reservation ledger

Use integer milli-credits. BUDGET_MILLI cannot exceed 1,100,000. USER_MILLI defaults to 50,000 and OPERATION_MILLI to 1,000. These are internal spending limits. MAX_MILLI_PER_CLIP defaults to zero and disables the gateway even with SARVAM_KEY.

The [public pricing page](https://www.sarvam.ai/api-pricing) does not establish this account's precise credit conversion, rounding or maximum charged amount per clip. Verify a conservative upper bound for every permitted 30-second request, including overhead, before setting MAX_MILLI_PER_CLIP. Dedicate the provider account or account for prior and external consumption by lowering the available pool. Set an independent provider cap. Without those preconditions the database ledger alone cannot guarantee actual external charges.

A PostgreSQL transaction advisory lock serializes reservations. Sum verified actual amounts and unverified holds globally and per user. Commit the consent and hold before provider dispatch. Duplicate operation IDs return 409 and cannot trigger another call. An unknown outcome, crash or success retains the full hold until settlement. No plaintext result cache or automated refunds.

Match ai_requests.id and provider_id with a verified billing record. Run python -m scripts.reconcile UUID VERIFIED_MILLI once. A row lock prevents competing settlements. Actual usage cannot exceed the hold or be negative. If the observed bill exceeds the bound, immediately disable dispatch, investigate all outstanding charges and revise the pool. Never release an ambiguous timeout based solely on HTTP status.

## Call and voice-note translation

Keep SARVAM_KEY on the backend. Configure the following conservative spending bounds in milli-credits using your account's rates. No user audio is sent during setup. No schema changes are required.

- MAX_MILLI_PER_CLIP covers up to 30 seconds of Saaras v4 audio. Verify the bound covers the REST and realtime rates. A zero value disables translation.
- MAX_MILLI_PER_TRANSLATE covers Mayura v1 for up to 1,000 source characters per window. Include minimum charges and rounding across short utterances. English output uses Saaras directly and skips this step.
- MAX_MILLI_PER_SPEECH covers optional Bulbul v3 playback for up to 1,000 translated characters per window, including rounding across utterances. Zero disables cloud narration. The client can still offer a matching local system voice or show captions.
- Set OPERATION_MILLI high enough for the combined bounds only after checking the rates. The same user and global ledger caps apply. Each note and each started 30 seconds of streaming audio reserves the full applicable amount, including silence. A live window can contain several provider requests. Retain the full hold when individual charges cannot be reconciled.

The client requires a separate action per call or note. Ask the other speaker before sharing audio. Live translation takes one remote audio track and stops on minimization, disconnect, explicit stop or hang-up. Decrypted audio travels through the backend to Sarvam. It is outside the call's end-to-end media path. The app keeps translated results in memory only.

Serve /translation-pcm.js as JavaScript over HTTPS and proxy WebSocket upgrades on /api/v1/ai/calls/{id}/translate. Deploy the backend with the updated requirements before the frontend. With CHROMIUM_PATH set, run `npm run test:translation` from frontend for a simulated call and note without provider usage.

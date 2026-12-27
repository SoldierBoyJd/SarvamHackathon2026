# Reservation ledger

Use integer milli-credits. BUDGET_MILLI cannot exceed 1,100,000. USER_MILLI defaults to 50,000 and OPERATION_MILLI to 1,000. These are internal spending limits. MAX_MILLI_PER_CLIP defaults to zero and disables the gateway even with SARVAM_KEY.

The [public pricing page](https://www.sarvam.ai/api-pricing) does not establish this account's precise credit conversion, rounding or maximum charged amount per clip. Verify a conservative upper bound for every permitted 30-second request, including overhead, before setting MAX_MILLI_PER_CLIP. Dedicate the provider account or account for prior and external consumption by lowering the available pool. Set an independent provider cap. Without those preconditions the database ledger alone cannot guarantee actual external charges.

A PostgreSQL transaction advisory lock serializes reservations. Sum verified actual amounts and unverified holds globally and per user. Commit the consent and hold before provider dispatch. Duplicate operation IDs return 409 and cannot trigger another call. An unknown outcome, crash or success retains the full hold until settlement. No plaintext result cache or automated refunds.

Match ai_requests.id and provider_id with a verified billing record. Run python -m scripts.reconcile UUID VERIFIED_MILLI once. A row lock prevents competing settlements. Actual usage cannot exceed the hold or be negative. If the observed bill exceeds the bound, immediately disable dispatch, investigate all outstanding charges and revise the pool. Never release an ambiguous timeout based solely on HTTP status.

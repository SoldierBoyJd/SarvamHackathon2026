# Sarvam AI Gateway

All Sarvam AI operations require a bound device, explicit per-operation consent (`share_with_sarvam: true`, `operation_id`, `consent_id`), per-user rate limits, and atomic budget reservation under a shared `pg_advisory_xact_lock` in `ai_requests`. No background jobs.

## Speech transcription (`POST /api/v1/ai/transcribe`)

Accepts `operation_id` and `consent_id` UUIDs, `share_with_sarvam` set to `true`, `language` and `pcm16`. Use standard base64 of mono signed little-endian PCM16 at 16 kHz, at most 480,000 samples. The gateway creates a WAV to bound duration independently of a client-supplied header.

The [official REST guide](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api) specifies `POST https://api.sarvam.ai/speech-to-text` with `api-subscription-key` and multipart file, model `saaras:v4`, mode `transcribe` and `language_code`. This implementation accepts `hi-IN`, `en-IN`, `gu-IN`, `mr-IN` and `ta-IN`. REST clips are limited to 30 seconds.

## Text translation (`POST /api/v1/ai/translate`)

Calls `POST https://api.sarvam.ai/translate` with `api-subscription-key` and JSON `input`, `source_language_code` (`auto` or supported BCP-47 code), `target_language_code` and `model` (`sarvam-translate:v1` up to 2,000 characters across 23 languages, or `mayura:v1` up to 1,000 characters across 11 languages). Returns `request_id`, `translated_text` and `source_language_code`.

## Memory & conversation summary (`POST /api/v1/ai/summarize`)

Calls `POST https://api.sarvam.ai/v2/chat/completions` with `api-subscription-key` and `model: "sarvam-105b"`, bounded to 8,000 input characters and `max_tokens: 512`. Returns `request_id` and `summary`.

## Privacy & verification

The response goes only to the requesting session after a second validity check. Logs and database rows omit audio, source text, transcripts, translations and summaries. The ledger stores `kind`, input units (`frames`) and provider reference. Network failures return a generic error and mark the reservation `uncertain` for reconciliation.

Only after verifying billing and obtaining consent, use `python -m scripts.smoke sample.pcm --consent-to-send-to-sarvam` with a Hindi test clip and a bound HTTPS test session. No live call was made during implementation.

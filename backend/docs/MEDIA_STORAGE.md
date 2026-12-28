# Private attachments

Use a private R2 bucket without public domains. Set R2_ACCOUNT, R2_BUCKET, R2_ACCESS and R2_SECRET with bucket-scoped read and write permissions. Configure bucket CORS for exact browser origins, GET and PUT, Content-Type and If-None-Match. Never log signed URLs. See [R2 presigned requests](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) and [conditional writes](https://developers.cloudflare.com/r2/api/s3/api/).

POST /media/upload-session with family_id and ciphertext size from 32 bytes through 50 MiB. The server creates a random attachment ID and derives a family-scoped key. PUT the exact Blob to the URL with returned headers. The browser supplies Content-Length. Signature scope includes that length, application/octet-stream and If-None-Match *. A 412 may mean a previous attempt succeeded. POST /media/{id}/finalize verifies object size and type by HEAD. The uploading device alone may finalize or request /retry. A finalized object supports family-authorized POST /media/{id}/download-authorisation. All grants expire after 120 seconds.

EncryptedQueue.queueMedia stores an already encrypted Blob up to 100 MiB. Keep its returned local ID. resumeMedia uses a browser Web Lock where available and up to twenty independently authorized objects, each up to 5 MiB. It probes interrupted transfers by finalizing the current part before requesting another URL. Keep returned IDs in order in the encrypted manifest and link them via attachment_ids. Database link order is unspecified. Call confirmMedia after the manifest is durably saved or the draft is discarded.

## Memory attachments

The editor accepts up to eight files totalling 25 MiB after photo processing. Each file uses a fresh AES-GCM key and IV. The family-encrypted entry holds the ordered part IDs, keys, sizes, captions and a small cover preview. The browser reassembles and authenticates each file before displaying or downloading it. Editing with attachment_ids replaces the links, an empty list removes all links and omitting the field preserves them. Removing a link does not purge the object from R2.

From frontend, run `npm run test:memories` with CHROMIUM_PATH set to a Chromium executable. This tests the editor and gallery against simulated API and storage endpoints. Check bucket CORS for each deployed origin and verify a real upload separately.

# PostgreSQL relationships

Six ordered Alembic revisions build the schema. UUID identifiers are generated in Python except the Supabase user ID. Timestamps use timezone-aware PostgreSQL columns. Calendar days are dates. The rotation migration revokes legacy sessions that lack a trustworthy provider mapping. A downgrade cannot restore those logins.

| Tables | Invariants |
|---|---|
| users, sessions, devices, device_key_packages | Unique session digest, token fingerprint and provider session. Revocation timestamps live on devices. Package fingerprints prevent duplicate publication. |
| families, family_members, invitations | Composite family and user membership, role check and one partial unique owner index. Service transactions maintain at least one owner. Invitation rows hold recipient, issuer, expiry and disposition. |
| conversations, conversation_members | Two composite foreign keys enforce matching family and current membership. Removing membership cascades participation. |
| operation_receipts, encrypted_messages, message_receipts | Device plus operation UUID is unique. Family plus sequence is unique. Message history has a conversation and sequence index. Delivery state is per receiving device. |
| family_entries, entry_versions, entry_media, encrypted_activity_responses | Timeline index by family, section, day and UUID. Immutable ciphertext revisions use entry plus version. Day and kind are current metadata only. |
| encrypted_attachments | Family, uploading device, declared byte count and finalization flag. Object name is derived from IDs. |
| ai_requests | One row per consent and operation holds reservation, verified settlement, frame count, outcome and provider reference. |
| calls, audit_events | Caller and recipient with expiration. Audit rows identify actor, action and target. No SDP storage. |

Content deletion is unavailable. No tombstones or server cursor rows are needed for the current append-only message feed. Membership removal is immediate for new authorized reads. Client copies and expired records need an explicit retention policy before launch. Run alembic check after schema changes and inspect generated downgrade constraints.

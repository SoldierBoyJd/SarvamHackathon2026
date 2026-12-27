# Engineering decisions

| Choice | Reason and trade-off |
|---|---|
| Feature files in one Python package | Keep policy and routes near each other while the product is small. Split a module when it gains independent storage or business workflows. |
| Supabase subjects as user IDs | Avoid a second password database and email lookups. Invitations require a known, already provisioned UUID. |
| One bound device per Supabase session | Refresh preserves the binding. A new login requires new device registration. Secure device recovery and linking need a reviewed client protocol. |
| Family lock for message sequence | Guarantees commit ordering. High-volume families serialize sends. |
| Family entries with shared revisions | Same author, visibility, pagination and version rules across memories, activities and events. |
| Separate demo and live databases | Existing local plaintext never enters an encrypted upload automatically. |
| No plaintext AI result cache | Lost responses cannot be replayed. Duplicate operation IDs suppress a second charge. |
| Direct application checks | No RLS or pooled tenant variables. A database role with table access can see all metadata. |
| Direct, immutable R2 chunks | Resumption happens at object boundaries. The client must authenticate the ordered manifest. |

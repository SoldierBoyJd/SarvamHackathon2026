# Our Roots

Open Menu → Our Roots or use the shortcut in Our Family. The /roots room uses the shared encrypted entry, media and device-key infrastructure. There is no schema migration. Release the backend before the frontend so older servers do not reject the new section.

## Data and permissions

* Members automatically appear in the tree. Each member can write one profile for their own account. A person entry represents a relative without a login. Adding a relative never creates a membership.
* Any member can create a connection. Only owners and administrators can correct or remove connections, remove relative profiles, link a person to a member with a binding, or change the shared theme. The family lock serialises creation of the shared theme and the single profile per member.
* Members can contribute traditions, origins, recipes, questions, stories and milestones. Authors and administrators can edit these entries. Changes require the current version. A story can reference a question, tradition or person. Questions and replies are visible to the family.
* The server stores kind, submission day, author, version and attachment links. Personal details, relationship endpoints and dates of family events are inside the encrypted payload. Graph checks are client-side. Missing endpoints, duplicate links and ancestry cycles are ignored while constructing the tree. Removing a relative does not delete linked stories, purge encrypted storage objects or remove an account.
* A room visit loads paginated records and the member directory. Photos and audio use the existing media queue. WebSocket notifications invalidate the Roots cache for other members after commit. The Timeline tab additionally loads the calendar and album.
* Shared styles combine existing Apnaa paintings with palettes and SVG motifs. The device chooses its lighting, language and diagram view. Automatic celebration decorations use the user's local Gregorian date. Set festival dates manually when they change every year.
* A reminder downloads an iCalendar file with a one-day alert. Import it into a calendar that supports alarms. Tree downloads and calendar files contain readable family information and should be kept private.

## Language tools

The editor uses the existing Sarvam gateway. Transcription accepts one clip up to 30 seconds. Translation and summarisation send only the Story field. Each operation requires consent. Repeated identical results are reused while the editor stays open. Append the output to preserve it in the encrypted entry. Read aloud uses a local device voice if available. No other AI provider is configured.

## Regression checks

Run the backend suite against a migrated disposable test database. In frontend run npm test, npm run build and npm run test:first-screen with CHROMIUM_PATH set. The browser test uses synthetic profiles and local mocks for storage, authentication and translation.

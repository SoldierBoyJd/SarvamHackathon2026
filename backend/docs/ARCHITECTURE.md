# Request flow

React → same-origin Cloudflare route → conventional Uvicorn process → FastAPI feature routers → SQLAlchemy async sessions → PostgreSQL. Browsers exchange encrypted bytes directly with private R2. Only the AI router sends explicitly selected audio to Sarvam.

The existing React routes cover home, conversations, calls, memories, activities, together, family, AI and settings. Zustand keeps demo network preferences. familyService merges mock data and Dexie. No authenticated shell or real encryption provider existed. The new apnaaApi and apnaaAuth services are opt-in. They never import the mock adapter or touch family_space_local_db.

app/core.py owns settings, engine and request transactions. app/models.py contains the shared relational model. app/main.py mounts feature modules, applies HTTP limits and disposes the engine on shutdown. Services use function-scoped yield dependencies so commit errors precede responses. Message and call paths commit explicitly before queuing hints. The AI path releases its database transaction before provider I/O.

One worker holds notification queues, signaling peers and throttles in memory. Disconnects lose hints. Message clients recover from PostgreSQL. Evaluate cross-process delivery before scaling out. Group calling would require an SFU evaluation, authenticated participant key distribution, media frame encryption and an independent review.

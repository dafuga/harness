# Tracker Hub Worker

Cloudflare Worker + SQLite-backed Durable Object implementing the authoritative Tracker sync hub protocol (`TrackerHubSyncService`).

## Endpoints

- `GET /health` — unauthenticated Worker liveness check (`{ ok: true, service: 'tracker-hub' }`)
- `GET /sync/health` — HMAC-authenticated journal identity and max sequence (`{ ok: true, hub, db_id, max }`)
- `POST /sync/push` — HMAC-authenticated atomic journal push with deduplication and per-node scoping
- `GET /sync/pull` — HMAC-authenticated journal pull with `since`, `limit`, and long-poll `wait`
- `POST /sync/permit-due` / `POST /sync/permit-automatic` — HMAC-authenticated due permission check
- `POST /sync/machine` — HMAC-authenticated fleet telemetry and run-history exchange

## Secrets

Configure per-node HMAC secrets as Worker secrets named `TRACKER_NODE_SECRET_<UPPER_SNAKE_NODE>`:

- `TRACKER_NODE_SECRET_DANIEL_PRIMARY_MBP`
- `TRACKER_NODE_SECRET_HARBOR_MBP_2`
- `TRACKER_NODE_SECRET_DCNUC3`
- `TRACKER_NODE_SECRET_CLAUDE_CLOUD`

An optional shared fallback `TRACKER_SYNC_SECRET` is also supported for non-scoped peers.

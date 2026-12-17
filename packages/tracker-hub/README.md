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

The Worker entrypoint checks every credential, then forwards the request to the Durable Object. A running object keeps the secrets it started with for as long as it has traffic, so it never checks them itself. This is what makes removing or rotating a secret take effect without waiting for the object to restart.

## Test address

The test hub runs on Cloudflare's default domain with no DNS route and no Cloudflare Access. Use synthetic data only. It uses its own object name, so the `authoritative` object stays empty for the cutover:

```bash
wrangler deploy \
  --var TRACKER_HUB_NODE:cloudflare-hub-test \
  --var TRACKER_HUB_DO_NAME:workers-dev-test
```

Set test secrets with `wrangler secret bulk` from stdin and delete them afterwards. With no secrets set, every sync route returns 401 and the import routes return 404.

Roll back with `wrangler rollback <version-id>`, or remove the test hub and its data with `wrangler delete --name harness-tracker-hub`.

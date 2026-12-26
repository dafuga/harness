# Tracker Hub Worker

Cloudflare Worker + SQLite-backed Durable Object implementing the authoritative Tracker sync hub protocol (`TrackerHubSyncService`).

## Endpoints

- `GET /health` — unauthenticated Worker liveness check (`{ ok: true, service: 'tracker-hub' }`)
- `GET /sync/health` — HMAC-authenticated journal identity and max sequence (`{ ok: true, hub, db_id, max }`)
- `POST /sync/push` — HMAC-authenticated atomic journal push with deduplication and per-node scoping
- `GET /sync/pull` — HMAC-authenticated journal pull with `since`, `limit`, and long-poll `wait`
- `POST /sync/permit-due` / `POST /sync/permit-automatic` — HMAC-authenticated due permission check
- `POST /admin/revoke` — refuse a node key or the one-time token at once (404 unless the token is set)
- `POST /sync/machine` — HMAC-authenticated fleet telemetry and run-history exchange

## Persistence contract for SchedulesServerFactory

The Worker owns these records in Durable Object SQLite. A caller can distinguish a successful empty read from an unavailable Hub by checking the HTTP result before using the response. Keep the last confirmed cursor on transport or authentication failure.

### Tasks and reminder schedules

1. [Push and pull routes](src/lib/projects-sessions/protocol/hubRoutes.ts) validate the request before writing. Malformed operation fields return 400. A scoped batch containing another node’s operation returns 403 as a whole.
2. [TrackerHubSqlStore](src/lib/projects-sessions/store/TrackerHubSqlStore.ts) inserts new operation IDs into `ops` and updates the projection in one transaction. After a lost response, resend the same IDs. Already stored IDs contribute zero to `applied`, even if the sender changed the payload. Use a new operation for an edit.
3. [Item projection](src/lib/projects-sessions/store/applyItemProjection.ts) compares each field’s hybrid logical clock with `items.clocks`. Only a strictly newer stamp replaces that field in `items.state`. An older operation can still populate a missing field. Appended notes use `item_notes` keyed by item and clock.
4. Pull reads `ops` in sequence order after `since`, including edits that lost a field conflict. Apply the page before advancing to `last`. Check `db_id` for a changed journal and use `max` to detect more pages.

### Reminder delivery

[The reminder job](src/lib/projects-sessions/timers/remindersJob.ts) reads the projected `remind_at` and its clock. A valid time on a task also qualifies. Done and ignored items and blocked reminders are excluded. The active Worker generation reconciles `timer_reminders` by item and schedule stamp, closing obsolete schedules on cancellation or reschedule. A failed sink reply moves `next_at` forward one minute. A recorded effect closes the row and suppresses replay. A schedule alone proves no delivery.

### Run history

[Machine reports](src/lib/projects-sessions/store/trackerHubTelemetry.ts) store the latest sample per authenticated node in `machines`. A malformed sample returns 400 before run import. The separate run transaction skips entries without a safe integer or nonempty string ID. It keys `runs` by the JSON pair of peer and ID, so peers can reuse local IDs. An identical retry leaves the feed unchanged. A different payload replaces the row in arrival order, so a stale report can replace a newer status.

The response joins `run_feed` to `runs` for up to 200 recent updates from other nodes. A peer cannot use that response to confirm its own run or infer that older runs are absent. Archived rows outside the feed remain in storage.

[Restart coverage](test/persistence-and-restart.test.ts) reopens isolated SQLite through Miniflare, then checks signed retries, conflicts and peer reads. [Timer coverage](test/timers-dispatch.test.ts) reopens a temporary SQLite file after a simulated 503. It checks that a rescheduled reminder waits the full minute, delivers once and stays closed on another restart. The cancelled reminder stays silent. This verifies storage with a fake clock and sink. It does not exercise live alarm scheduling or provider delivery.

## Secrets

Configure per-node HMAC secrets as Worker secrets named `TRACKER_NODE_SECRET_<UPPER_SNAKE_NODE>`:

- `TRACKER_NODE_SECRET_DANIEL_PRIMARY_MBP`
- `TRACKER_NODE_SECRET_HARBOR_MBP_2`
- `TRACKER_NODE_SECRET_DCNUC3`
- `TRACKER_NODE_SECRET_CLAUDE_CLOUD`

An optional shared fallback `TRACKER_SYNC_SECRET` is also supported for non-scoped peers.

The Worker entrypoint checks every credential, then forwards the request to the Durable Object. A running object keeps the secrets it started with for as long as it has traffic, so it never checks them itself. This is what makes removing or rotating a secret take effect without waiting for the object to restart.

## Revoking a key

Deleting a Worker secret is not immediate: Cloudflare can serve the previous version for about a minute. Revoke the key first, which the hub object enforces on the next request, then delete the secret:

1. Set a one-time `TRACKER_HUB_IMPORT_TOKEN`.
2. `POST /admin/revoke` with `Authorization: Bearer <token>` and `{"node":"<name>"}`. The answer is `{"ok":true,"revoked":true}`.
3. `POST /admin/revoke` with `{"token":true}` to revoke the one-time token itself.
4. Delete both Worker secrets.

A revoked key stays refused, so give the node a new key rather than setting the old one again.

## Test address

The test hub runs on Cloudflare's default domain with no DNS route and no Cloudflare Access. Use synthetic data only. It uses its own object name, so the `authoritative` object stays empty for the cutover:

```bash
wrangler deploy \
  --var TRACKER_HUB_NODE:cloudflare-hub-test \
  --var TRACKER_HUB_DO_NAME:workers-dev-test
```

Set test secrets with `wrangler secret bulk` from stdin and delete them afterwards. With no secrets set, every sync route returns 401 and the import routes return 404.

Roll back with `wrangler rollback <version-id>`, or remove the test hub and its data with `wrangler delete --name harness-tracker-hub`.

To deploy and record the Workers Version ID to Hub (non-fatal when `HARNESS_HUB_ORIGIN` or `HARNESS_HUB_TOKEN` is unset), run `bun run --cwd packages/tracker-hub deploy` (or pass `-- --version-id <uuid>` to `bun scripts/record-worker-release.ts --worker tracker-hub` after a manual `wrangler deploy`).

## Isolated job rehearsal

The default Worker runs a minute trigger against `authoritative`. Each job
starts off and requires a separate fenced selection. Deploying code must never
select owners. Verify the production R2 binding and remove all rehearsal keys
before targeting the authoritative object. Never reuse the rehearsal bucket.

Configure `TRACKER_WEB_PUSH_CONFIG` as a secret containing the native sender's
web-push.json. The Worker uses the Hub sender API and encrypted Web Push.
Chief alerts, digests, reminders and recurring intents enter the durable Chief
inbox. Set `TRACKER_CHIEF_WEBHOOK_URL` and optional `TRACKER_CHIEF_WEBHOOK_BEARER`
as secrets for outbound delivery. The Chief job drains that outbox. A queued
intent does not establish that a host launched a process. Drafts have no send sink.
No known program calls `/sync/chief/pickup` or `/sync/chief/ack` today. Inbox rows
acknowledged over 90 days ago are pruned daily; unacknowledged rows are kept.

The rehearsal environment requires `TRACKER_ENV=test`, the `workers-dev-test`
object and its own R2 bucket. Use synthetic data only. Timer effects are simulated.

Select each job through the admin job-owner endpoint with its current generation.
Jobs default to off. Signed node keys are required for drafts, phone replica and
model status. Only `TRACKER_JOBS_NODE` can publish models. Owner review requires
a separate explicitly configured `TRACKER_DRAFT_OWNER_NODE`. Backup endpoints
require admin authentication. Switch jobs off before ending the rehearsal.

Run `bun run test:unit test/worker-integration.test.ts` for MOCK entrypoint coverage.
The fixture uses Miniflare SQLite, local R2 and synthetic callers. Keep its binding
names and signed examples aligned when changing these routes.

## Phase 5 offline parity

Run `bun run test:unit test/protocol-conformance.test.ts` here. The Phase 5 cases
use `phaseFiveFixture({ mock: true })` by default. Only Vitest in test mode can
start it. The deployed Worker imports no fixture and has no mock binding.

Pass `now` and `destinations` to the code under test. Use `at(milliseconds)` to
move the clock and `setOutcome` to select `online`, `outage` (503 before delivery)
or `lost-ack` (timeout after delivery). Compare `calls` with deduplicated `effects`.
`restart()` reconstructs the native notification service over the same memory
queue and receipts. The separate persistence test restarts a local SQLite Worker.
All fixture logs begin with `[MOCK]`. No external delivery or paid calls are needed.

When a delivery contract changes, its owner updates the synthetic cases in
`test/support/phaseFiveFixture.ts` and the expected receipts and timing in
`test/protocol-conformance.test.ts`. Compare with the native webhook delivery
tests and rerun both suites. Never copy live payloads or credentials.
For release, the combined rehearsal owner can explicitly opt into one signed
health request to the approved test Worker with a zero-dollar spend limit.
These offline checks provide no live delivery evidence.

## Claims and landing

The node-scoped POST routes `/sync/area-claim` and `/sync/landing` use the
`claims` and `landing` fences independently. A disabled Worker returns 503.
Drain claims and reconcile authorized merges on the current owner before
handoff. The Worker refuses to transfer a live claim, waiter or pending merge.
Waiting tickets expire after two minutes. A lost merge reply requires the
original peer to inspect the pin and reconcile before releasing its ticket.

The signed peer attests a passing check with `record-receipt`. The Worker
matches the ticket, peer, item, PR, repository, base and candidate head.
A tree-only lookup forces a new check. Include the head to reuse an exact
receipt. A direct authorization without a matching check is denied.
The landing client must still read the current remote base and PR head,
perform the merge and verify its parents. The Worker never calls GitHub.
Releasing an authorized slot invalidates earlier checks for that repository.

Run `bun run test:unit test/area-landing.test.ts test/area-landing-handoff.test.ts`
here. The Vitest-only `areaLandingFixture({ mock: true })` uses signed loopback
requests, a restartable SQLite Worker and deterministic disposable commits
with no Git remotes. It compares commit parents and trees in place of paid
checks. The route owner updates the fixture and assertions with protocol changes.

For the isolated rehearsal, coordinate one deployment through 043pkp on the
primary Mac with a zero-dollar spend limit. Use only synthetic items and two
test peers. Repeat the claims, queue and handoff cases with the Mac job stopped
during Worker ownership. Verify a single journal effect after replay, restart
and inspect the pin, drain, then transfer back and verify the Worker refuses
requests while the unrelated lease renews. Record the checked SHA, Worker
version and rollback version. Never invoke a real merge in this rehearsal.

## Full native snapshot rehearsal

Use a fresh isolated object, with jobs and ordinary writers stopped. Keep the source snapshot and queued spoke operations for rollback. The public TEST address takes synthetic fixtures only. Real data requires the approved protected target and a separately approved cutover.

From the repository root, use a private directory and supply the temporary admin token through the approved runner environment.

```sh
umask 077
bun scripts/tracker-hub-export.ts --db "$COPY" --out "$BUNDLE" --include-spoke-cursors --import-into "$EMPTY_DB"
bun scripts/tracker-hub-migration/uploadSnapshot.ts "$BUNDLE" "$SOURCE_NODE" "$TARGET_ORIGIN" > "$REPORT"
```

Use the snapshot command for cutover checks. The older `--upload-url` only sends metadata and journal operations. A count match there can miss lost flags, clocks, runs and drafts.

Compare every source table and column with the restored database. The snapshot uploader reads back stored batches through per-column SHA-256 digests and reports the verified row count for each column. It checks hub identity, maximum sequence and live counts for metadata, operations, items, notes, runs, drafts and machines. The Worker stores all native rows in ordered pages. Other tables are retained there without activating native job queues. The Worker backup format does not automatically include those pages. Keep the original SQLite backup.

The snapshot projects `tracker_area_claims` into the Worker's active `area_claims` table. Use a fresh object and import before selecting job owners. Select `claims` on the Worker first, then `mac-supervisor` and `starts` on the primary Mac. Check each selection's `allowed` result. Exclude `claims` from the Mac's requested jobs. A starts-only Mac checks paths through its signed hub link and holds repository starts if that check fails.

Before opening writes, verify a signed overlapping request names the imported holder. During TEST, keep a NUC claim active and verify that the Mac holds a nested path and launches on a disjoint path. Drain claims before changing their owner. Retain the native backup for rollback.

Stop on any mismatch. Retry only identical batches against an isolated target or restart on a new object. Check signed spoke drain and replay before reopening writes. Revoke temporary node keys and the import token, remove the bindings, and verify unsigned sync returns 401 and disabled import returns 404. Restore the previous TEST version after rehearsal. A rehearsal grants no permission to change DNS, Access or the live hub.

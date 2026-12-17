# Cloudflare Tracker Hub Cutover & Rollback Runbook

This runbook covers migrating the authoritative Harness Tracker hub from `daniel-primary-mbp` to the Cloudflare Worker + SQLite Durable Object hub (`packages/tracker-hub`), demoting `daniel-primary-mbp` to a spoke, and switching all four nodes (`dcnuc3`, `harbor-mbp-2`, `daniel-primary-mbp`, `claude-cloud`) to sync against the Cloudflare hub.

## Safety Invariants (Non-Negotiable)

1. **Never two hubs**: `daniel-primary-mbp` must be stopped, fenced (`tracker-legacy-fence.json` + LaunchAgent plist changed to `role: "spoke"`), and disconnected from the old tunnel route before the Cloudflare hub accepts live writes.
2. **Preserve `db_id` and `ops.seq`**: The export/import bundle preserves `meta.db_id`, `meta.created_at`, and exact `ops.seq` numbering so existing spokes resume from their stored cursors without losing pending local ops or triggering unnecessary full replays.
3. **Preserve final DB and spoke queues**: Keep an immutable pre-cutover copy of the frozen Mac hub DB (`tracker.db`), its config files, and never wipe any spoke's local SQLite DB (which holds unpushed local ops).
4. **Never expose secrets**: Never paste Cloudflare API tokens, Access service tokens, or per-node HMAC secrets into chat, logs, or Tracker notes. All secret files must stay mode `0600` and owned by the service user.
5. **Never touch sibling files**: Use `scripts/tracker-spoke-switch.ts` to update spokes; it modifies only `upstream` (and optionally `syncSecretFile`) in `tracker.json` with an atomic `0600` backup and leaves all sibling files in `~/.config/harness/` untouched.

---

## Steps Requiring Daniel (Explicit Approval / Action Gate)

Nothing below may be executed autonomously without Daniel's action or explicit go:

| #   | Step                                                   | Why Daniel Is Needed                                                                                                                                                                                                                                                              | Secret / Infra Handling                                                                             |
| --- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 1   | **Cloudflare API token / Wrangler sign-in**            | Provision scoped Cloudflare credential (Workers Scripts Edit, Durable Objects, DNS Edit for `novaylo.com`, Zero Trust Access Apps & Service Tokens)                                                                                                                               | Store only in Credential Vault / local private `0600` file; never in chat or notes                  |
| 2   | **Production Worker + DO deploy approval**             | Explicit production deploy approval for `packages/tracker-hub` (`wrangler deploy`) and uploading per-node HMAC Worker secrets (`wrangler secret put`)                                                                                                                             | Run from a trusted machine with Vault access (`daniel-primary-mbp`)                                 |
| 3   | **DNS route + Cloudflare Access app & service tokens** | Point `tracker-sync.novaylo.com` to the Cloudflare Worker route (retiring the primary Mac tunnel route), configure the Cloudflare Access application, and issue/renew per-node service tokens (`daniel-primary-mbp`, `harbor-mbp-2`, `dcnuc3`, `claude-cloud`; see also `cmze47`) | Deliver each node's Access JSON file (`0600`) out-of-band (Vault / sealed grant for `claude-cloud`) |
| 4   | **Cutover window "go"**                                | Authorize the brief freeze window while both Macs (`daniel-primary-mbp` and `harbor-mbp-2`) are online so the Mac hub can be frozen, exported, imported, and fenced cleanly                                                                                                       | Confirm active agent runs are paused or checkpointed before freeze                                  |
| 5   | **`claude-cloud` egress allowlist** (`xndgbf`)         | Add `tracker-sync.novaylo.com`, `dafuga-harness.pages.dev` (and optional `dafuga.cloudflareaccess.com`, plus `github.com` / `api.github.com`) to Claude Duet's egress allowlist                                                                                                   | Hostnames only; zero secrets                                                                        |

---

## Pre-Flight Checklist (Before Cutover Window)

- [ ] `packages/tracker-hub` tests pass and local `wrangler dev` spoke sync test passed (`1x4mvs`).
- [ ] `scripts/tracker-hub-export.ts` and `scripts/tracker-spoke-switch.ts` tests pass (`e64x9y`).
- [ ] All four nodes have their target per-node Access credential file (`0600`, `{ "clientId": "...", "clientSecret": "..." }`) and per-node HMAC sync secret file (`0600`, >= 32 chars) staged on disk — **not yet activated** in `tracker.json`.
- [ ] Worker secrets for all four nodes (`daniel-primary-mbp`, `harbor-mbp-2`, `dcnuc3`, `claude-cloud`) are configured on the Cloudflare Worker.
- [ ] Both `daniel-primary-mbp` and `harbor-mbp-2` are online and reachable.
- [ ] Record current `max(seq)` and pending push counts on `daniel-primary-mbp`, `dcnuc3`, and `harbor-mbp-2`.

---

## Phase 1 — Freeze the Mac Hub (`daniel-primary-mbp`)

1. **Drain online spokes first** (best-effort): while the Mac hub is still up, let `dcnuc3` and `harbor-mbp-2` complete a sync cycle so pending pushes are minimal. Any ops that remain unpushed on a spoke are preserved in that spoke's local SQLite DB and will push automatically after cutover because `db_id` and `ops.seq` are preserved.
2. **Stop all Mac hub LaunchAgents** on `daniel-primary-mbp`:
   ```bash
   UID_NUM=$(id -u)
   launchctl bootout "gui/${UID_NUM}/local.harness.tracker-recover" || true
   launchctl bootout "gui/${UID_NUM}/local.harness.tracker-health" || true
   launchctl bootout "gui/${UID_NUM}/local.harness.tracker" || true
   ```
3. **Verify zero hub processes and closed sync port**:
   ```bash
   pgrep -fl "tracker serve" || echo "no tracker serve running"
   lsof -iTCP -sTCP:LISTEN -P | grep -E "49301|49302|7701" || echo "ports closed"
   ```
4. **Checkpoint WAL and take an immutable pre-cutover snapshot** (never edit the snapshot):
   ```bash
   STAMP=$(date -u +%Y%m%dT%H%M%SZ)
   SNAP_DIR="$HOME/backups/tracker/pre-cf-cutover-${STAMP}"
   mkdir -p -m 700 "$SNAP_DIR"
   sqlite3 "$HOME/.local/share/tracker/tracker.db" "PRAGMA wal_checkpoint(TRUNCATE);"
   cp -p "$HOME/.local/share/tracker/tracker.db" "$SNAP_DIR/tracker.db"
   cp -p "$HOME/.config/harness/tracker.json" "$SNAP_DIR/tracker.json"
   cp -p "$HOME/.config/harness/tracker-legacy-fence.json" "$SNAP_DIR/tracker-legacy-fence.json"
   cp -p "$HOME/Library/LaunchAgents/local.harness.tracker.plist" "$SNAP_DIR/local.harness.tracker.plist"
   chmod 600 "$SNAP_DIR"/*
   ```

---

## Phase 2 — Final Export, Import into Durable Object, and Verification

1. **Export the frozen snapshot into a chunked, checksummed DO import bundle**:
   ```bash
   BUNDLE_DIR="$SNAP_DIR/bundle"
   bun scripts/tracker-hub-export.ts \
     --db "$SNAP_DIR/tracker.db" \
     --out "$BUNDLE_DIR" \
     --chunk-size 5000 \
     --json > "$SNAP_DIR/export-summary.json"
   ```
2. **Verify bundle integrity locally** (optional local SQLite round-trip smoke check):
   ```bash
   bun scripts/tracker-hub-export.ts --out "$BUNDLE_DIR" --verify-only --json
   ```
   Record from `manifest.json`: `dbId`, `createdAt`, `maxSeq`, `counts.ops`, `counts.items`, `counts.item_notes`, `counts.exportedMeta`, and `chunks.length`.
   - **Dry-run sizing baseline (`dcnuc3` DB copy, 2026-12-17)**: `132,442` ops, `5,042` items, `98,994` item_notes, `1,077` exported meta rows (`3` spoke cursor keys stripped) -> `28` chunks (`102.15 MiB` total, ~3.9 MiB/chunk), full export + SHA-256 verification + SQLite replay completed in ~26 s with 100% exact count & `db_id` parity.
3. **Import chunks into the Cloudflare Durable Object**:
   - Stage the one-time `TRACKER_HUB_IMPORT_TOKEN` secret on the Worker (`wrangler secret put TRACKER_HUB_IMPORT_TOKEN`), then upload the verified bundle (`chunks/meta.ndjson` and `chunks/ops-0001.ndjson` ... `chunks/ops-NNNN.ndjson`, automatically sub-batched into `<= 500` ops / `<= 1.5 MiB` requests) with the token passed via environment variable (never on the command line):
     ```bash
     TRACKER_HUB_IMPORT_TOKEN="<one-time-token>" \
       bun scripts/tracker-hub-export.ts \
         --out "$BUNDLE_DIR" \
         --upload-url "https://tracker-sync.novaylo.com" \
         --json > "$SNAP_DIR/upload-summary.json"
     ```
   - Confirm `verification.ok === true` (`dbIdMatch`, `maxSeqMatch`, `opsMatch`, `itemsMatch`, `itemNotesMatch` all `true`) in `upload-summary.json`.
   - **Revoke the one-time import token first** (`POST /admin/revoke` with `{"token":true}`, then expect `401` from `GET /admin/import/status`). Deleting the secret alone can take about a minute to reach every Cloudflare machine.
   - **Then remove the token** (`wrangler secret delete TRACKER_HUB_IMPORT_TOKEN`) and verify `GET /admin/import/status` returns `404`.
   - The deployed Worker must check credentials in its entrypoint (`hubGate.ts`). Earlier builds checked them inside the Durable Object, where a removed token or node key kept working while spokes were polling.
   - **Local `wrangler dev` rehearsal baseline (`dcnuc3` DB copy, 2026-12-17)**: exported `132,574` ops (`5,048` items, `99,091` item_notes, `28` chunks) in `1.0 s`; uploaded in `271` batches in `44.2 s` with 100% parity; restarted `wrangler dev` without `TRACKER_HUB_IMPORT_TOKEN` (`404` on `/admin/import/status`, persisted `db_id` + `max=132574` on `/sync/health`); switched an isolated `dcnuc3` spoke via `scripts/tracker-spoke-switch.ts` and verified live bidirectional sync (`132574 -> 132575`, `pending_push: 0`, zero cursor reset).
4. **Verify counts and identity on the Cloudflare hub**:
   - Call `GET https://tracker-sync.novaylo.com/sync/health` (with Access + HMAC headers).
   - Confirm:
     - `ok === true`
     - `db_id === manifest.dbId`
     - `max === manifest.maxSeq`
   - Confirm DO table counts match `manifest.counts` (`ops`, `items`, `item_notes`).
   - **STOP AND DO NOT PROCEED** if any count or `db_id` mismatches. Investigate or abort (Mac hub is still frozen and intact).

---

## Phase 3 — Permanently Fence and Demote `daniel-primary-mbp` (Anti-Split-Brain)

Before switching traffic or starting any node, make it **impossible** for `daniel-primary-mbp` to ever restart as a hub:

1. **Remove/disable the old Cloudflare Tunnel ingress rule** that routed `tracker-sync.novaylo.com` to `daniel-primary-mbp` and ensure DNS/Worker route points exclusively to the Cloudflare Worker.
2. **Demote `tracker-legacy-fence.json`** (`~/.config/harness/tracker-legacy-fence.json`, mode `0600`):
   - Change `"role": "hub"` -> `"role": "spoke"`.
   - Remove `"syncPort"`.
   - Because `verifyTrackerLegacyFence()` enforces `config.role === fence.role` and `config.syncPort === fence.syncPort`, `tracker serve --role hub` will now hard-fail on startup even if invoked manually.
3. **Demote `tracker.json`** (`~/.config/harness/tracker.json`, mode `0600`):
   - Change `"role": "hub"` -> `"role": "spoke"`.
   - Remove `"syncPort"` and `"nodeSyncSecretFiles"`.
   - Add `"upstream": { "url": "https://tracker-sync.novaylo.com", "accessFile": "<path-to-primary-access.json>", "nodeScoped": true }`.
   - Keep `"hostEffects"`, `"autolaunch"`, `"notifications"`, `"database"`, `"apiPort"`, `"legacyFenceFile"`, and `"syncSecretFile"` intact.
4. **Update the LaunchAgent plist** (`~/Library/LaunchAgents/local.harness.tracker.plist`):
   - Change `--role` argument from `hub` to `spoke`.
   - Validate with `plutil -lint ~/Library/LaunchAgents/local.harness.tracker.plist`.
   - **Do not bootstrap it yet** — wait until Phase 4 step 3 after canary spoke verification succeeds.

---

## Phase 4 — Switch Spokes in Order

Switch one spoke at a time and verify push/pull before moving to the next. Always run `--dry-run` first!

### 1. `dcnuc3` (Always-On Canary Spoke)

1. Dry-run and apply switch:

   ```bash
   bun scripts/tracker-spoke-switch.ts \
     --config "$HOME/.config/harness/tracker.json" \
     --url "https://tracker-sync.novaylo.com" \
     --access-file "$HOME/.config/harness/tracker-access-cf.json" \
     --node-scoped true \
     --tag pre-cf-hub \
     --dry-run

   bun scripts/tracker-spoke-switch.ts \
     --config "$HOME/.config/harness/tracker.json" \
     --url "https://tracker-sync.novaylo.com" \
     --access-file "$HOME/.config/harness/tracker-access-cf.json" \
     --node-scoped true \
     --tag pre-cf-hub
   ```

2. Restart systemd service and verify:
   ```bash
   systemctl --user restart harness-tracker.service
   journalctl --user -u harness-tracker.service -n 40 --no-pager
   ```
3. Confirm:
   - `dcnuc3` connects to `https://tracker-sync.novaylo.com` with HTTP 200.
   - All pending local ops on `dcnuc3` drain to 0 (`pushed_seq` catches up) without resetting `hub_db_id`.
   - Create a test note on a scratch/status item and confirm `GET /sync/health` increments `max`.

### 2. `harbor-mbp-2` (Second Mac Spoke)

1. Run `bun scripts/tracker-spoke-switch.ts` with `--dry-run`, then apply (pointing to `https://tracker-sync.novaylo.com` and `harbor-mbp-2`'s Access file, `--node-scoped true`).
2. Restart LaunchAgent:
   ```bash
   UID_NUM=$(id -u)
   launchctl kickstart -k "gui/${UID_NUM}/local.harness.tracker"
   ```
3. Confirm `harbor-mbp-2` pulls the canary note from `dcnuc3` and pushes its own test note cleanly.

### 3. `daniel-primary-mbp` (Newly Demoted Spoke)

1. Bootstrap the updated `--role spoke` LaunchAgents:
   ```bash
   UID_NUM=$(id -u)
   launchctl bootstrap "gui/${UID_NUM}" "$HOME/Library/LaunchAgents/local.harness.tracker.plist"
   launchctl bootstrap "gui/${UID_NUM}" "$HOME/Library/LaunchAgents/local.harness.tracker-health.plist"
   launchctl bootstrap "gui/${UID_NUM}" "$HOME/Library/LaunchAgents/local.harness.tracker-recover.plist"
   ```
2. Confirm:
   - `daniel-primary-mbp` starts cleanly in `role: "spoke"` (no sync listener bound on `syncPort`).
   - Pulls canary notes from `dcnuc3` and `harbor-mbp-2`.
   - `hostEffects` (adapter polling + watchdog CoS delivery) remain active because `validateHostEffectOwner()` keys on `config.node === 'daniel-primary-mbp'`, not `role === 'hub'`.

### 4. `claude-cloud` (Cloud Spoke)

1. Once Daniel has updated the egress allowlist (`xndgbf`) and approved the sealed grant (`0hw5tn` / `6jrhdk`), verify `claude-cloud` (already configured on port `49301` with `nodeScoped: true` + Cloudflare Access) pulls and pushes cleanly against `https://tracker-sync.novaylo.com`.

---

## Phase 5 — Placement of Hub-Only Jobs

In the native hub (`src/services/projects-sessions/tracker-node-service/trackerNodeRuntime.ts` and `TrackerSupervisorService.ts`), several background jobs were previously gated on `role === 'hub'`. When the hub moves to a Cloudflare Worker + Durable Object, assign each job as follows:

| Hub-Only Job                                      | Code Reference                                                      | Target Home                                                                                        | Rationale                                                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Database backups**                              | `TrackerBackupService` (`configuredTrackerBackups`)                 | **Worker Cron Trigger -> R2** (primary) + optional periodic pull on `dcnuc3` (`~/backups/tracker`) | Always-on, zero Mac dependency; DO exports periodic snapshot/bundle to R2                         |
| **HTTP webhooks & Web Push**                      | `TrackerNotificationService` (URL targets), `TrackerWebPushService` | **Worker Cron Trigger / DO Alarm**                                                                 | Stateless outbound HTTPS + VAPID web push fits Workers natively and works while both Macs are off |
| **Local tmux / CLI notifications & CoS messages** | `TrackerNotificationService` (`tmux` targets), `chiefMessageWorker` | **Designated spoke** (`daniel-primary-mbp` primary, `dcnuc3` fallback)                             | Requires local OS `tmux` socket access; cannot run in Cloudflare Workers                          |
| **Digest sessions**                               | `trackerDigestSession.ts`                                           | **Designated always-on spoke (`dcnuc3`)** (or `daniel-primary-mbp` when online)                    | Spawns local CLI/session tooling                                                                  |
| **Recurring / Box jobs**                          | `TrackerRecurringService`, `TrackerJobProcessAdapter` (`box_jobs`)  | **Designated always-on spoke (`dcnuc3`)**                                                          | Spawns local OS child processes; cannot run in Cloudflare Workers                                 |
| **Chief review publication**                      | `chiefReviewWorker` (`publishApprovedReviews`)                      | **Worker Cron Trigger / DO Alarm**                                                                 | Pure SQLite/journal transition on the hub DB                                                      |
| **Model status table**                            | `trackerNodeRouting` (`~/coding/model-status.md`)                   | **Designated spoke** (`daniel-primary-mbp` or `dcnuc3`)                                            | Reads local file and replicates table via normal spoke op sync                                    |
| **Adapter polling & Watchdog CoS**                | `hostEffects` (`validateHostEffectOwner`)                           | **Stays on `daniel-primary-mbp`**                                                                  | Already gated on `config.node === 'daniel-primary-mbp'`, not `role === 'hub'`                     |

---

## Phase 6 — Rollback Runbook

### Rollback Triggers

Trigger rollback immediately if any of the following occurs during or shortly after cutover:

- Imported DO `db_id`, `maxSeq`, `ops`, `items`, or `item_notes` counts do not match `manifest.json`.
- Canary spoke (`dcnuc3`) fails HMAC/Access auth or triggers an unexpected cursor reset loop.
- Sync latency, 5xx errors, or DO SQLite errors persist beyond the cutover window.

### Rollback Procedure

1. **Stop all spokes** so no new ops are pushed during rollback:
   - `dcnuc3`: `systemctl --user stop harness-tracker.service`
   - `harbor-mbp-2`: `launchctl bootout gui/$(id -u)/local.harness.tracker`
   - `daniel-primary-mbp` (if already started as spoke): `launchctl bootout gui/$(id -u)/local.harness.tracker`
2. **Capture any post-cutover ops from the Cloudflare DO** (if any spoke already pushed after Phase 4):
   - Export delta ops with `seq > manifest.maxSeq` from the DO (or disable the Worker route first so the DO is frozen, then export delta ops) and apply them to `daniel-primary-mbp`'s `tracker.db` before restarting the Mac hub. If **zero** ops were pushed (`DO max === manifest.maxSeq`), the frozen Mac DB is already exact.
3. **Roll back each spoke's `tracker.json`** using the exact backup path recorded during Phase 4:
   ```bash
   bun scripts/tracker-spoke-switch.ts \
     --config "$HOME/.config/harness/tracker.json" \
     --rollback "$HOME/.config/harness/tracker.json.bak-pre-cf-hub-<timestamp>"
   ```
4. **Restore `daniel-primary-mbp` as hub** from `$SNAP_DIR`:
   - Restore `tracker.json`, `tracker-legacy-fence.json`, and `~/Library/LaunchAgents/local.harness.tracker.plist` (`chmod 600` on config/fence, `plutil -lint` on plist).
   - Restore the Cloudflare Tunnel DNS/ingress route for `tracker-sync.novaylo.com` pointing back to `daniel-primary-mbp`.
   - Bootstrap `local.harness.tracker`, `local.harness.tracker-health`, and `local.harness.tracker-recover` on `daniel-primary-mbp`.
5. **Restart spokes** (`dcnuc3`, `harbor-mbp-2`) and confirm `/sync/health` and normal push/pull resume against `daniel-primary-mbp`.

---
status: planned
shippedIn: null
unitIds:
  - service.projects-sessions-cloud-fallback-queue
owner: null
reviewedAt: null
---

# Cloud-reachable Tracker fallback queue and split-brain fence

Refs `dafuga/harness#2122`, `#2123`, `#2126`, tracker `bsdqf6cead`, and `t6j64n` spoke design.

## Goal

When Daniel's Macs are offline, an approved cloud Claude spoke (`node: "claude-cloud"`, `role: "spoke"`, `hostEffects: { mode: "held" }`) can pull ready tasks, post notes/alerts/flags, and mark work done against a cloud-reachable fallback queue on the Cloudflare Hub — while enforcing a monotonic epoch fence so the primary Mac hub and fallback queue can never split-brain.

## Consistency with `t6j64n` and `#2125`

- The cloud worker remains a standard Tracker spoke (`claude-cloud`) using the native `TrackerHubOperation` journal shape (`op_id`, `item_id`, `hlc`, `node`, `actor`, `fields`).
- Every pushed operation must satisfy the same node-scoping rule as `TrackerHubSyncService`: `node === lease.node`, `op_id === hlc`, and the HLC suffix matches `lease.node`.
- Access requires an active, unrevoked, non-expired lease issued by `#2125` (4h default / 8h max per `#2123`, or updated if Daniel changes it). No long-lived hub or Cloudflare secrets live in the cloud container.

## Split-brain fence (`~/.claude/CLAUDE.md` rule in code)

1. **Monotonic epoch:** starts at `1` owned by the primary hub (`daniel-primary-mbp`, bound to its `dbId`).
2. **Activation guard (`activateFallback`):** refuses to enter `cloud-fallback` unless:
   - `primaryStopped === true` OR `primaryHeartbeatAgeMs >= offlineGraceMs` (default 5 min), AND
   - `fenceRecorded === true` (proving the primary hub is fenced from restarting as an uncoordinated hub), AND
   - `expectedEpoch === state.epoch` and `dbId === state.dbId`.
   - Advances `epoch` by 1 and records `baseSeq` plus any preserved spoke queue cursors.
3. **Stale primary rejection (`assertPrimaryCanWrite`):** if the primary Mac wakes with `epoch < state.epoch` (or while `mode === 'cloud-fallback'`), writes are rejected with `409 stale-hub-epoch` until it reconciles.
4. **Atomic reconciliation (`reconcilePrimary`):** when the primary Mac wakes, it verifies `primaryStore.dbId === state.dbId` and `expectedEpoch === state.epoch`, drains all queued cloud-fallback ops in ascending sequence order into `primaryStore.applyOps(...)` (deduplicated by `op_id`), preserves all pre-existing primary/spoke ops, advances `epoch` by 1, and returns ownership to `mode: 'primary'`.

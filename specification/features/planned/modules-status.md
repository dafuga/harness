---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Module progress

## Overview

Run `harness modules status` or `tracker modules` for a one-line report on Harness and Harbor App.
Add `--json` for counts, the report time, and the Git revisions that supplied the data.
The Hub Home board offers the same report under Module progress when a linked Mac supplies it.

## Acceptance criteria

- Count active Harness unit IDs and the Harbor units listed in its breakdown indexes or present
  as unit contracts. Show Harbor parent modules with no breakdown separately.
- Count written contracts and dated passing reviews by either Opus or Neon. Show documented
  dispositions separately and count missing contracts against the known plan.
- Count unique modules with a successful build checkpoint or proof on `main`. Check landing
  against `main` even when the contract plan is on a different branch.
- Show queued, running and failed modules from committed queue replicas. Deduplicate repeated
  jobs and modules. Preserve unknowns when data is unavailable.
- Count completed builds per device over the previous 60 minutes and estimate the remaining
  time at that observed rate. Report unattributed receipts and leave ETA unknown at zero rate.
- Both CLI entry points agree on the same inputs, and the default report takes seconds on pinned
  real repositories. Hub fixtures exercise counts and missing inputs at desktop, tablet and phone widths.

## Sources and operation

The CLI reads the local `origin/main` ref, falling back to local `main` when necessary. It does
not fetch. The source repositories default to `~/projects/harness` and `~/projects/harbor-app`.
Override them with `--harness-root` or `--harbor-root`. Pick a local contract ref with
`--harness-plan` or `--harbor-plan` when a reviewed contract branch is awaiting merge.

Each source repository contributes its `refs/harness/tasks` queue if present. Supply other
local replicas with repeatable `--harness-queue [device=]path` or `--harbor-queue [device=]path`.
Use a device label for a replica whose work is attributable to that device. Omit it for mixed
queues. The owning device can use the same options through `HARNESS_MODULE_STATUS_ROOT`,
`HARNESS_MODULE_STATUS_PLAN_REF`, `HARNESS_MODULE_STATUS_QUEUES`, and corresponding
`HARBOR_MODULE_STATUS_*` settings. Queue settings accept a platform path-delimited list.

Harness landing proof includes registered example scenarios with a named test file on main.
Harbor reads explicit coverage records. A worker acceptance can also prove landing when its
evidence commit is reachable from main. Queue aggregates contain no task text, local paths,
or worker payloads. The linked desktop publishes only the aggregate over the existing
encrypted Home connection. Git fixtures and the existing synthetic linked-computer browser
fixture use no providers, external networks, or paid calls. A real read also costs zero and
runs against already-synced Git evidence.

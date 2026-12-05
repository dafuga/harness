# Deterministic Automatic Task Pipeline — Design Note

Tracker item: `ayxv61cbkr`

## Summary

Replace long-running coordinator model sessions (which accumulate 5–20 MB of growing chat context per feature) with deterministic Harness TypeScript code. Orchestration runs with **zero model in the loop**. A model is called **only** as a short, stateless one-shot for three bounded judgment steps.

## Deterministic Orchestration (Code, Zero Model)

1. **Contract Plan & DAG Loader** (`planLoader.ts`)
   - Reads `contracts.json` (compatible with existing `specification/loops/<feature>/contracts.json` such as `w9f30x`).
   - Computes dependency edges from explicit `dependsOn` arrays and/or `wave` ordering (`1` -> `2A` -> `2B` -> `3`).
   - Validates acyclicity and disjoint `ownerFiles` before any launch.
2. **SQLite Checkpoint Store** (`pipelineStore.ts`)
   - Persists pipeline runs, per-module status (`pending`, `running`, `verifying`, `landed`, `failed`, `held`), attempt history, model rungs, host placements, verification receipts, quota holds, and idempotent action keys in `bun:sqlite`.
   - Resume retains landed modules. Reconciliation of active Tracker child sessions still needs a durable launch receipt.
3. **Capacity & Load Placement Guard** (`capacityGuard.ts`)
   - Queries `tracker place --kind claude --json` (covering `daniel-primary-mbp`, `harbor-mbp-2`, and `dcnuc3` NUC) to select a computer with CPU/RAM/session-slot headroom.
   - Respects `maxConcurrency`; capacity waits never count as failed module attempts.
4. **Weekly Quota Guard (97% Stop)** (`quotaGuard.ts`)
   - Checks provider weekly quota before each launch. Installed Tracker status currently supplies provider holds, so a live fleet run waits for a weekly reading.
   - Holds launches for any provider at `>= 97%` weekly usage (configurable, default `97%`), recording percent, source, and reset timestamp. Quota holds never count as failed module attempts.
5. **Module Dispatch, Verification, Retry & Escalation** (`pipelineEngine.ts`)
   - Spawns ready modules automatically in isolated git worktrees / Tracker sessions with a small, bounded single-module prompt (feature goal + that module's contract only).
   - Default rung: `claude-haiku-5-5` (medium).
   - Resolves the worker commit and runs the contract's verification command or declared tests from a detached checkout of that revision.
   - **Retry once**: first failure retries automatically on `claude-haiku-5-5` with the capped failure tail.
   - **Escalate by rule**: second failure invokes the one-shot triage hook, then escalates to the next rung (`claude-sonnet-5-5`, medium).
   - **Land passing modules**: fast-forwards / merges verified module commits in dependency order onto the integration branch and records progress via `tracker note`.

## What Stays Model-Driven (3 Short One-Shots Only)

| One-shot                           | When called                                             | Input (bounded)                                  | Default model                                                                                                                                                                             | Why model-driven                                                                                                      |
| ---------------------------------- | ------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1. Feature split & contract writer | Start of a feature without `contracts.json`             | Feature spec + design ref                        | `claude-sonnet-5-5` writes ALL contracts; separate `claude-sonnet-5-5` session reviews; `claude-opus-5-5` spot-checks ~1 in 10 (`whwnsb` 30 Nov routing; Hydrogen retired from contracts) | Turning product specs into disjoint modules, types, invariants, and test contracts requires semantic design judgment. |
| 2. Twice-failed module triage      | Only after a module fails 2 worker attempts             | Module contract + capped failure tails (<= 4 KB) | `claude-sonnet-5-5`                                                                                                                                                                       | Distinguishing a contract bug/ambiguity from a worker implementation mistake requires diagnostic reasoning.           |
| 3. Final integration review        | Once after all modules land and integration checks pass | Diff stat + contract list + check summary        | `claude-sonnet-5-5` or `gemini-4-neon:medium`                                                                                                                                             | Catching cross-module semantic wiring issues that isolated unit tests miss.                                           |

Each one-shot runs in a fresh, stateless invocation with a small purpose-built prompt — never a growing chat session.

The CLI starts from an existing contract plan. The Sonnet author and reviewer routes and Opus sampling are defined in policy. Contract generation and review orchestration still need to be wired into task intake.

## CLI Surface

Registered under `harness task pipeline`:

- `harness task pipeline run --plan <contracts.json> --tracker <id> [--branch <ref>] [--max-concurrency <n>] [--quota-stop <pct>] [--mock] [--json]`
- `harness task pipeline status --run <id> [--db <path>] [--json]`
- `harness task pipeline resume --run <id> [--db <path>] [--mock] [--json]`
- `harness task pipeline plan --plan <contracts.json> [--json]` (prints computed DAG / wave order and validation without executing)

## Mock Mode & Verification

- `--mock` (or `HARNESS_PIPELINE_MOCK=1`, rejected when `NODE_ENV=production`) runs the full engine against deterministic, network-free adapters and emits `[MOCK]` in logs.
- Cost estimate for one real 2-module feature proof: ~5–15 minutes wall time, zero coordinator session tokens, Haiku worker tokens only (existing Claude subscription, zero incremental API spend).

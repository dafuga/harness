# Contract pipeline

Run from the root of a Harness checkout with Claude Code already signed in and an active Tracker item. Pass 1–100 distinct active unit IDs from the committed registry. The command reads the source at HEAD and requires a clean unit registry.

```sh
mkdir -p .cache/harness
cat > .cache/harness/placement-verification.json <<'JSON'
{
  "function.execution-runtimes-score-resource-host": ["test/utils/execution-runtimes/score-resource-host.test.ts"],
  "function.execution-runtimes-rank-resource-placement": ["test/utils/execution-runtimes/rank-resource-placement.test.ts"]
}
JSON
bun scripts/contract-pipeline.ts \
  --item h12bs4rq87 \
  --feature placement-contracts \
  --goal 'Refresh placement scoring and ranking contracts without changing behavior' \
  --out .cache/harness/placement-contracts \
  --budget-usd 4 --parallel 3 \
  --verification-map .cache/harness/placement-verification.json \
  function.execution-runtimes-score-resource-host \
  function.execution-runtimes-rank-resource-placement
```

The planner runs once before any owner or writer. The script validates the map against registered units, file ownership and dependency edges. Internal cycles and duplicate normalized responsibilities stop the run. External dependencies come from the pinned registry. Include both ends of a connection to check its types. Pass `--from-scratch` to omit prior contracts from the writer prompts.

Owners publish named shapes before writing begins. The script passes those shapes to their consumers and records each handoff in the run receipt. Proposed shape changes and planner decisions also reach the coordinating Tracker run through `tracker alert --peer`. Owners and writers run in disjoint batches of up to 13 units with up to `--parallel` concurrent calls (8 by default). Harness resource admission applies to each call. Claude sessions have no workspace tools.

Each draft is checked for its sections, exact connection shapes, named states and example references, descriptions, duplicates and size. The writer gets one correction attempt with the exact error. A consumer can ask for a different shape. The planner arbitrates one round of requests, affected owners republish approved shapes, and writers reconcile against the revised shapes. Every contract is checked again before the set locks. Opus independently checks a stable sample of 10%, rounded up to at least one, as drafts pass. Planning, shaping, writing and arbitration use Sonnet 5.5.

The new output directory contains the pinned commit, module map, published shapes, checked drafts and `events.ndjson`. Events include peer messages, timings, reported model IDs, provider token counts when available and API-equivalent costs. The budget is split across the maximum possible calls and passed to Claude Code as a per-session API cap. The offline tests use simulated model and Tracker responses and make zero paid calls.

For builds with module completion checks, supply `--verification-map` with committed runnable tests for every selected unit. The paths are disjoint because each worker can edit its own verification files. After a successful run, admit the locked tasks from the pinned source commit using the standard module queue. The generated inputs specify Haiku 5.5 medium.

```sh
out=.cache/harness/placement-contracts
harness task feature placement-contracts \
  --goal 'Refresh placement scoring and ranking contracts without changing behavior' \
  --tldr 'Refresh placement scoring and ranking contracts'
harness task add --input "$out"/tasks/*.json
bun scripts/contract-pipeline/compactBuild.ts "$out" 32
```

A compact build sends Haiku the locked contract and only its assigned files. The model returns indexed edits without workspace tools. Harness still claims each task, runs its declared tests and completion checks, and stores the resulting review checkpoint. The worker count can range from 1 to 100, with model slots governed by host admission.

Pass `--build-workers 100` with a verification map to admit and build each contract after its
checks and any sampled review pass. Streaming freezes the owner-published shapes before writers
start. The final set check still covers all selected units. The worker retries a failed task once
in the same pool and records timestamps for admission, model responses and attempts.

A contract failure retains diagnostics and leaves the completed `tasks` directory absent. In a
streaming run, already-admitted tasks and their checkpoints remain in the native queue. Use a new
feature ID and output directory for another run.

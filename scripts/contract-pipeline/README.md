# Contract pipeline

Run from the root of a Harness checkout with Claude Code already signed in and an active Tracker item. Pass 1–100 distinct active unit IDs from the committed registry. The command reads the source at HEAD and requires a clean unit registry.

```sh
mkdir -p .cache/harness
bun scripts/contract-pipeline.ts \
  --item h12bs4rq87 \
  --feature placement-contracts \
  --goal 'Refresh placement scoring and ranking contracts without changing behavior' \
  --out .cache/harness/placement-contracts \
  --budget-usd 4 --parallel 3 \
  function.execution-runtimes-score-resource-host \
  function.execution-runtimes-rank-resource-placement
```

The planner runs once before any owner or writer. The script validates the map against registered units, file ownership and dependency edges. Internal cycles and duplicate normalized responsibilities stop the run. Out-of-scope dependencies stay anchored to their registered units. Include both ends of a connection when you want typed shape checks across it.

Owners publish named shapes before writing begins. The script delivers requests, owner shapes, and consumer responses through `tracker alert --peer` on your item. The named module identities route the corresponding messages to the author sessions. Writers run in parallel up to `--parallel` (8 by default), subject to local Harness resource admission. Claude sessions have no workspace tools.

Each draft is checked for its sections, exact connection shapes, named states and example references, descriptions, duplicates and size. The writer gets one correction attempt with the exact error. A consumer can ask for a different shape. The planner arbitrates one round of requests, affected owners republish approved shapes, and writers reconcile against the revised shapes. Every contract is checked again before the set locks. Opus independently checks a stable sample of 10%, rounded up to at least one, as drafts pass. Planning, shaping, writing and arbitration use Sonnet 5.5.

The new output directory contains the pinned commit, module map, published shapes, checked drafts and `events.ndjson`. Events include peer messages, checks, timings, reported models and API-equivalent costs. The budget is split across the maximum possible calls and passed to Claude Code as a per-session API cap. The three-module smoke test targets one minute. The 100-module pilot targets ten minutes. The offline tests use injected model and Tracker adapters and make zero paid calls. Update those fixtures alongside changes to the structured responses.

After a successful run, admit the locked tasks from the pinned source commit using the standard module queue. The generated inputs specify Haiku 5.5 medium.

```sh
out=.cache/harness/placement-contracts
harness task feature placement-contracts \
  --goal 'Refresh placement scoring and ranking contracts without changing behavior' \
  --tldr 'Refresh placement scoring and ranking contracts'
for task in "$out"/tasks/*.json; do
  harness task add --input "$task" || break
done
```

A failed run retains diagnostics and leaves the `tasks` directory absent. Use a fresh output directory for another run.

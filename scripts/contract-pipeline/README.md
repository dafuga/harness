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

The streaming planner writes responsibilities for numbered entries while owners publish shapes from the pinned registry edges. Writers start once both are checked. The non-streaming planner runs before owners and may propose named bindings. The script validates the map against registered units, file ownership and dependency edges. Internal cycles and duplicate normalized responsibilities stop the run. External dependencies come from the pinned registry. Include both ends of a connection to check its types. Pass `--from-scratch` to omit prior contracts from the writer prompts.

Owners publish named shapes before writing begins. The script passes those shapes to their consumers and records each handoff in the run receipt. Proposed shape changes and planner decisions also reach the coordinating Tracker run through `tracker alert --peer`. Owners and writers run in disjoint batches of up to 13 units with up to `--parallel` concurrent calls (8 by default). Harness resource admission applies to each call. Claude sessions have no workspace tools.

For batches larger than 16, the first 12 modules get individual writer sessions. A verification timing map orders those sessions by longest test duration. Sonnet 5.5 writes the contracts, then receives a separate prompt within the same Claude Code
session to check and revise its drafts. The reply contains only changed drafts under the same response schema as the first call. The prompt includes exact findings from the deterministic
checker. A valid draft locks after the final deterministic check. A remaining invalid draft
receives an individual correction so its batchmates can proceed. Non-streaming runs can arbitrate
one round of proposed connection changes, republish affected owner shapes, and reconcile writers.

Writers and same-session checks use the same system prompt file with instructions, the map and
owner shapes. One call per effort warms the five-minute cache. Planning, shaping and compact
Haiku calls disable caching because they use one-shot inputs. Use
`--compare-writer-effort` to assign equal low- and medium-effort groups, or
`--writer-effort low|medium` to select one effort. Low is the default for the Fable-follow-up benchmark. The independent audit of the previous split remains separately reported.

The new output directory contains the pinned commit, module map, published shapes, checked drafts and `events.ndjson`. Events include peer messages, timings, reported model IDs, provider token counts when available and API-equivalent costs. The budget is split across the maximum possible calls and passed to Claude Code as a per-session API cap. The offline tests use simulated model and Tracker responses and make zero paid calls.

For builds with module completion checks, supply `--verification-map` with committed runnable tests for every selected unit. The paths are disjoint because each worker can edit its own verification files. After a successful run, admit the locked tasks from the pinned source commit using the standard module queue. The generated inputs specify Haiku 5.5 medium.

```sh
out=.cache/harness/placement-contracts
harness task feature placement-contracts \
  --goal 'Refresh placement scoring and ranking contracts without changing behavior' \
  --tldr 'Refresh placement scoring and ranking contracts'
harness task add --input "$out"/tasks/*.json
bun scripts/contract-pipeline/compactBuild.ts "$out" 10
```

A compact build sends Haiku the locked contract and only its assigned files. The model returns indexed edits without workspace tools. Harness still claims each task, runs its declared tests and completion checks, and stores the resulting review checkpoint. The requested queue width can range from 1 to 100. Up to ten Haiku workers are active, subject to host admission.

Pass `--build-workers 10` with a verification map to admit and build each contract after its
self-review and deterministic checks pass. Streaming freezes the owner-published shapes before writers
start. The final set check still covers all selected units. The worker retries a failed task once
in the same pool and records timestamps for admission, model responses and attempts.

A contract failure retains diagnostics and leaves the completed `tasks` directory absent. In a
streaming run, already-admitted tasks and their checkpoints remain in the native queue. Use a new
feature ID and output directory for another run.

Once the timed run and combined tests finish, run `bun scripts/contract-pipeline/reviewBenchmark.ts
<output-directory> <timed-report.json>` from the pilot checkout. The command asks Opus to audit
every contract and build with its pinned source, module checkpoint and test outcomes. It writes
`opus-review.json` separately from the timed stage receipts. The timed `cost.json` records
API-equivalent cost per requested module and how many calls returned no cost receipt.

Use the audit command with --retry-failed to review only modules without a returned verdict.

A stalled Sonnet call is bounded by 45 seconds plus 35 seconds per assigned module and by 30
seconds of silence after stream output starts. A timed-out writer starts a fresh session once.
A matching declared verification command carries a tree-bound LCOV report into reduction. The
ten build slots reuse isolated reduction worktrees and reconcile analytics after the batch.

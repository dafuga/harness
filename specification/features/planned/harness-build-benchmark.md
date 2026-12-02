---
status: planned
shippedIn: null
unitIds: []
owner: p8ad25hax8
reviewedAt: null
---

# Harness build benchmark

Tracker `p8ad25hax8`. Compare the same three requests under the offline adapters and real model routing. Also measure the approved [Hub single-list build](harness-build-lists-input.md) as a fourth workload. The inputs below are fixed before the first measured invocation. [Command design and estimates](https://github.com/dafuga/harness/pull/775)

## Design-only plan scores

The planner received a page name, located the approved artboards and design-library sheets, and generated plain-language data needs, main sections and shared components. The evaluator used the handwritten reference and a separately frozen design rubric. The references were committed at `e8a27f515` before reviewing the generated descriptions. The two full reports retain every match, its reason, direct uses, component placement, library decision, crop overlap and model receipt.

| Page                                                              | Visual concepts found / expected | Extra parts | Data needs found / expected | Main sections found / expected | Shared parts found / expected | Named library reuse found / expected | Mean matched crop IoU | Model spend |
| ----------------------------------------------------------------- | -------------------------------: | ----------: | --------------------------: | -----------------------------: | ----------------------------: | -----------------------------------: | --------------------: | ----------: |
| [List detail](../../evidence/build-plans/scores/design-detail.md) |                            13/16 |          23 |                         7/7 |                            3/4 |                          9/11 |                                  0/1 |                 0.497 |   $0.159272 |
| [Lists index](../../evidence/build-plans/scores/design-index.md)  |                             5/10 |           4 |                         6/6 |                            2/2 |                           2/7 |                                  1/1 |                 0.911 |   $0.049878 |

The detail plan located the item row and omitted its match to the **List items** library sheet. The index plan reused **List card** and described its internal progress, status and area without declaring them as separate parts. The desktop reference covers the main content. Each generation also saw Mac and phone artboards, so an extra denotes a difference from that reference. Mean crop IoU includes only matched parts.

Run this offline in the scorer checkout. Set `page` to `detail` or `index`. The correspondence file records reviewed synonyms and data facets and pins both inputs by SHA-256. Exact design labels match automatically. Multiple fields can satisfy one data need and one field can serve multiple needs.

```sh
page=detail
dir=test/support/build-plan-scores
bun scripts/score-design-plan.ts --reference "$dir/design-reference/$page.json" --generated "$dir/design-runs/$page.json" --review "$dir/design-review/$page.json"
```

### Independent canonical-command rerun

Two independent `dcnuc3` checkouts at `a9bfca5956baba47f24862be6654f37684fab862` contained the saved page-design manifests, approved artboards and library. Neither contained a unit catalog, handwritten plan, reference fixture or previous generator output. Each command received only the page name. The evaluator used the same frozen design rubric after both commands exited.

| Command                                                                                        | Visual parts found / missed / extra | Main and shared parts found | Data needs found | Named library reuse | Direct uses found | Mean matched crop IoU | Model spend |
| ---------------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------- | ---------------- | ------------------- | ----------------- | --------------------: | ----------: |
| [`harness plan page HubListDetailPage`](../../evidence/build-plans/scores/canonical-detail.md) | 13 / 3 / 21                         | 3/4 main, 9/11 shared       | 7/7              | 1/1                 | 6/21              |                 0.540 |   $0.168446 |
| [`harness plan page HubListsPage`](../../evidence/build-plans/scores/canonical-index.md)       | 6 / 4 / 9                           | 2/2 main, 3/7 shared        | 6/6              | 1/1                 | 4/9               |                 0.597 |   $0.103802 |

Both runs matched the named library sheet. The detail plan separated the item row variants and omitted the sidebar as a distinct parent. The index plan declared the progress bar and status badge. Its footer combined the area tag and activity text. For replay, use the command above with `canonical-runs` and `canonical-review` in place of `design-runs` and `design-review`.

The older code-inventory experiments below use a different rubric and are retained as historical measurements.

## Fixed requests

| Kind and name                   | Exact goal text                                                                                                                                              | Acceptance observable                                                                                                                                            | Real cap |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| component `EmptyState`          | Add an optional hint to EmptyState after its existing content. Preserve the rendered element and omit the hint when empty.                                   | Default and blank preserve existing markup. A supplied hint appears once after the children.                                                                     | $5       |
| page `BenchmarkReadingQueue`    | Build a read-only reading queue with title and author rows. Show an empty state when there are no books.                                                     | Two fixture books appear in supplied order, including a wrapping title. Zero books shows the shared empty state. Desktop, tablet and phone show the same data.   | $5       |
| feature `BenchmarkSavedReading` | Let a reader save a book, reopen the saved list and remove it. Keep saved books across reloads.                                                              | Save the same book twice, reload, remove it, reload and observe the empty state. Verify each step of the approved E2E plan and inspect timestamped video frames. | $12      |
| page `HubListDetailPage`        | Use the approved rkvben Lists design and the single-list build input in specification/features/planned/harness-build-lists-input.md. Skip design generation. | Existing design reference, real mapped contracts and writer, shared tester results, revision-bound screenshots on MB2.                                           | $5       |

Run benchmark-only changes in isolated disposable checkouts. Preserve receipts and evidence before cleanup. Only the Hub single-list view is intended for product delivery. Use the same input baseline for both modes in each pair. Record the checkout commit, CLI commit or release, input document revision, host, item/fixture ID, receipt and timestamps so a later reader can repeat each run. Keep retries as separate attempts. If a dependency changes, start a new pair or disclose both revisions.

## Execution and accounting

1. Run mock mode first. Use deterministic successful fixtures and a fresh receipt for each request. The fake review only advances mock runs. Verify zero paid calls from the mock receipt and retain its stage records. Allow the real workflow to stop at design review for the three new benchmark changes. For Lists, bind the prior approval to the four exact artboards.
2. Start each real run with an explicit dollar cap. Use the router's actual model and effort, including retries and fallbacks. PR #775 estimates $2–3 for a component, about $5 for a page and $9–13 for a feature. Its small-run estimate is 30–60 minutes excluding review. These figures are planning estimates. Record measured spend separately, including cost on failed attempts.
3. Record command wall time in minutes. Retain stage start/end times and separate model execution, review wait and queue wait when reported. Report a missing effort, duration or cost as unreported. A skipped stage gets its reason. Identify the implementation author from the writer session and resulting diff. Attribute any reused code to its input revision.
4. Keep one row per stage attempt, including design, contracts/map, check data, code, shared tester, feature E2E and video. Record fixture actor, model/effort or deterministic runner, duration, USD, verdict and evidence for each. Use the shared tester's actual row counts and unresolved rows for the real verdict. Store feature video and inspected frame timestamps with the run. The command owner's own test results belong to its qualification record.
5. After each Harness invocation, append the exact command and outcome here and post a Tracker note beginning `CMD:`. Keep estimates, fixture verdicts and real verdicts identifiable even when a run stops early.

| Run             | Mode          | Stage and attempt  | Actor / model / effort |         Minutes | USD | Result / writer / evidence                                        |
| --------------- | ------------- | ------------------ | ---------------------- | --------------: | --: | ----------------------------------------------------------------- |
| Lists preflight | installed CLI | command dispatch 1 | CLI, no model started  | see command log |   0 | Exit 1, unknown command 'build'. No implementation or tester run. |

## Results on dcnuc3, 2 December

CLI candidate `52434c6d23dc8db7ab0019be23a48c5bf825bd45` has the same source tree as [PR #778 at 5753378](https://github.com/dafuga/harness/commit/5753378c9222c05b052841b5e1afe20476d6d723). The four inputs were frozen on local commit `4f9a151edf3c49105564081dbb1259f3e6fd25fe` (published input tree on [c156bda](https://github.com/dafuga/harness/commit/c156bda16ac73ae172262c041caeca76c59e96e5)). Commands used the candidate source CLI on the path shown below, with the input checkout as the working directory. All four mock receipts reached review in one process and completion in a second.

| Request               | Fixture receipt | Start + continue wall min | Fixture tester | Real dispatch min | Real result              |
| --------------------- | --------------- | ------------------------: | -------------- | ----------------: | ------------------------ |
| EmptyState            | `p8ad25-m0-1`   |                    0.0114 | pass           |            0.0060 | stopped before inventory |
| BenchmarkReadingQueue | `p8ad25-m0-2`   |                    0.0114 | pass           |            0.0058 | stopped before inventory |
| BenchmarkSavedReading | `p8ad25-m0-3`   |                    0.0115 | pass           |            0.0056 | stopped before inventory |
| HubListDetailPage     | `p8ad25-m0-4`   |                    0.0117 | pass           |            0.0059 | stopped before inventory |

Every real dispatch returned exit 1 with `Live pipeline adapters are unavailable. Use --mock for an offline build.` Each stopped before any stage, with no writer, tester verdict, video or model charge. On the Lists mock run, the command ran fixture design and required a simulated approval despite the goal asking to use the existing designs. This run exposes the missing approval binding.

### Fixture stage observations

All 30 observations below had one attempt, a fixture actor, no model or effort, $0 cost and a fixture pass. The only implementation writer in each receipt was `MOCK implementation fixture`. The feature recorded simulated E2E and video marker checks. No source changes, actual journey video or UI screenshots were produced. Durations are minutes per stage, rounded to ten decimal places. Each column is one run.

| Stage      | Actor                       |               EmptyState |             ReadingQueue | SavedReading |        HubListDetailPage |
| ---------- | --------------------------- | -----------------------: | -----------------------: | -----------: | -----------------------: |
| inventory  | MOCK inventory script       |             0.0000000676 |             0.0000000563 | 0.0000000554 |             0.0000000911 |
| design     | MOCK design fixture         |             0.0000000394 |             0.0000000401 | 0.0000000532 |             0.0000000609 |
| review     | MOCK tracker fixture        |             0.0000000496 |             0.0000000570 | 0.0000000540 |             0.0000000531 |
| contracts  | MOCK contract fixture       |             0.0000000432 |             0.0000000472 | 0.0000000443 |             0.0000000431 |
| check-data | MOCK example fixture        |             0.0000000184 |             0.0000000235 | 0.0000000206 |             0.0000000209 |
| code       | MOCK implementation fixture |             0.0000000150 |             0.0000000165 | 0.0000000175 |             0.0000000165 |
| tester     | MOCK shared tester fixture  |             0.0000000153 |             0.0000000163 | 0.0000000157 |             0.0000000137 |
| e2e        | MOCK journey fixture        | outside requested stages | outside requested stages | 0.0000000138 | outside requested stages |
| video      | MOCK video fixture          | outside requested stages | outside requested stages | 0.0000000137 | outside requested stages |

## Command log

Paths are relative to the task input checkout. The `pr703` directory contains the registry from the exact revision in the Lists input. Exit codes and wall minutes come from the invoking process on dcnuc3.

- 11:56:16 UTC · `harness contracts map specification/features/planned/harness-build-benchmark.md` — Look up benchmark input ownership. Exit 1, 0.0180 min.
- 11:56:29 UTC · `harness info activity` — Inspect activity registration and liveness rules. Exit 0, 0.0081 min.
- 11:56:29 UTC · `harness contracts map specification/features/planned/hub-lists.md` — Find owner of the existing Lists specification. Exit 1, 0.0172 min.
- 11:56:44 UTC · `harness activity register --label 'Codex p8ad25' --model gpt-6.2-astra --task 'Benchmark build and run approved Hub list detail' --units reports.component.projects-sessions-hub-home-hub-list-detail-page` — Register benchmark and Lists intake activity. Exit 0, 0.0120 min.
- 11:57:12 UTC · `harness contracts map packages/reports/src/components/projects-sessions/hub-home/HubListDetailPage.svelte --root ../p8ad25-evidence/pr703` — Locate single-list owner and recorded callers in PR 703. Exit 0, 0.0251 min.
- 11:57:31 UTC · `harness contracts show reports.component.projects-sessions-hub-home-hub-list-item-row --root ../p8ad25-evidence/pr703` — Read the item-row interactions and attribution inputs. Exit 0, 0.0347 min.
- 11:57:31 UTC · `harness contracts show reports.component.projects-sessions-hub-home-hub-list-detail-page --root ../p8ad25-evidence/pr703` — Read registered PR 703 detail contract and state declarations. Exit 0, 0.0355 min.
- 11:57:31 UTC · `harness contracts search EmptyState -i --limit 3` — Look up benchmark component with stable public identity. Exit 0, 0.0443 min.
- 11:58:04 UTC · `harness build --help` — Check installed Lists build entry and support for approved design input. Exit 0, 0.0098 min.
- 11:58:33 UTC · `harness build page HubListDetailPage --from p8ad25hax8 --goal 'Use the approved rkvben Lists design and the single-list build input in specification/features/planned/harness-build-lists-input.md. Skip design generation.' --budget-usd 5` — Probe installed real Lists build with the approved-design requirement. Exit 1, 0.0122 min.
- 12:07:52 UTC · `harness build component EmptyState --from p8ad25-m0-1 --goal 'Add an optional hint to EmptyState after its existing content. Preserve the rendered element and omit the hint when empty.' --budget-usd 5 --mock` — EmptyState fixture start. Exit 0, 0.0058 min.
- 12:07:53 UTC · `harness build continue p8ad25-m0-1 --mock --mock-review p8ad25-m0-1` — EmptyState fixture review and completion. Exit 0, 0.0057 min.
- 12:07:53 UTC · `harness build page BenchmarkReadingQueue --from p8ad25-m0-2 --goal 'Build a read-only reading queue with title and author rows. Show an empty state when there are no books.' --budget-usd 5 --mock` — BenchmarkReadingQueue fixture start. Exit 0, 0.0057 min.
- 12:07:54 UTC · `harness build continue p8ad25-m0-2 --mock --mock-review p8ad25-m0-2` — BenchmarkReadingQueue fixture review and completion. Exit 0, 0.0057 min.
- 12:07:55 UTC · `harness build feature BenchmarkSavedReading --from p8ad25-m0-3 --goal 'Let a reader save a book, reopen the saved list and remove it. Keep saved books across reloads.' --budget-usd 12 --mock` — BenchmarkSavedReading fixture start. Exit 0, 0.0058 min.
- 12:07:56 UTC · `harness build continue p8ad25-m0-3 --mock --mock-review p8ad25-m0-3` — BenchmarkSavedReading fixture review and completion. Exit 0, 0.0057 min.
- 12:07:57 UTC · `harness build page HubListDetailPage --from p8ad25-m0-4 --goal 'Use the approved rkvben Lists design and the single-list build input in specification/features/planned/harness-build-lists-input.md. Skip design generation.' --budget-usd 5 --mock` — HubListDetailPage fixture start. Exit 0, 0.0060 min.
- 12:07:58 UTC · `harness build continue p8ad25-m0-4 --mock --mock-review p8ad25-m0-4` — HubListDetailPage fixture review and completion. Exit 0, 0.0057 min.
- 12:08:31 UTC · `harness build component EmptyState --goal 'Add an optional hint to EmptyState after its existing content. Preserve the rendered element and omit the hint when empty.' --budget-usd 5` — EmptyState real model dispatch. Exit 1, 0.0060 min.
- 12:08:32 UTC · `harness build page BenchmarkReadingQueue --goal 'Build a read-only reading queue with title and author rows. Show an empty state when there are no books.' --budget-usd 5` — BenchmarkReadingQueue real model dispatch. Exit 1, 0.0058 min.
- 12:08:33 UTC · `harness build feature BenchmarkSavedReading --goal 'Let a reader save a book, reopen the saved list and remove it. Keep saved books across reloads.' --budget-usd 12` — BenchmarkSavedReading real model dispatch. Exit 1, 0.0056 min.
- 12:08:34 UTC · `harness build page HubListDetailPage --from p8ad25hax8 --goal 'Use the approved rkvben Lists design and the single-list build input in specification/features/planned/harness-build-lists-input.md. Skip design generation.' --budget-usd 5` — HubListDetailPage real model dispatch. Exit 1, 0.0059 min.

## Approved-design reader and live inventory

On CLI milestone 1, `03f3994b12e647077621efbb400ff17e020075e6`, the Lists dry run used checkout `9882fec6083663ecabe6892f4b813a171eeae24b` with the existing #703 detail component. Inventory returned `operation: create` and `target: null`. The page request needs to resolve the existing component before generating implementation. This was a dry run, with no model call or tester result. The final command below ran from that checkout.

- 12:26:46 UTC · `harness info scaffolds` — Inspect available code scaffolds for command-owned modules. Exit 0, 0.0110 min.
- 12:26:46 UTC · `harness info naming` — Find naming and scaffolding guidance for a private CLI operation. Exit 0, 0.0109 min.
- 12:26:46 UTC · `harness contracts map src/commands/development-tooling/build-design-input` — Check ownership of the new private design reader. Exit 1, 0.0219 min.
- 12:26:46 UTC · `harness contracts show service.planning-collaboration-design-canvas-service-committed-canvas` — Inspect Git-backed design source contract for reuse. Exit 0, 0.0345 min.
- 12:26:46 UTC · `harness loop search feature` — Find the reusable workflow for this new CLI input capability. Exit 0, 0.6150 min.
- 12:31:41 UTC · `harness build page HubListDetailPage --from p8ad25hax8 --goal 'Use the approved rkvben Lists design and the single-list build input in specification/features/planned/harness-build-lists-input.md. Skip design generation.' --budget-usd 5 --dry-run` — M1 Lists inventory on PR 703 with the approved goal. Exit 0, 0.0289 min.

## Resumable live inventory on merged main

On dcnuc3 the merged CLI at `a886eeeaff79372c89a5acf2fe5794c71d191169` started all three fixed requests from their original input tree, `4f9a151edf3c49105564081dbb1259f3e6fd25fe`. Each command created a real Tracker item and committed its inventory receipt. Resume these items with the next CLI that supports design. Inventory used the script, with no model or effort and $0 charged. Design, contract mapping, check data, code and tester have not run. The feature's E2E and video stages are pending. There is no implementation writer or tester verdict yet.

| Workload              | Tracker item | Inventory operation | Stage minutes | Receipt commit on dcnuc3                   |
| --------------------- | ------------ | ------------------- | ------------: | ------------------------------------------ |
| EmptyState            | `vzabsw75vs` | change              |      0.038117 | `2b38113ed943ee5d004a95871c315e55394fff46` |
| BenchmarkReadingQueue | `famw5frwn7` | create              |      0.037841 | `eeac8ce6a3309b27c3939354db2a7e1ec21c893a` |
| BenchmarkSavedReading | `ayvdbpx8d0` | create              |      0.037769 | `bf4f8da695b13ac34a62f54e63a9125cf598b2ed` |

The component continuation stopped with “Inventory is complete. This revision requires the design runner before it can advance.” The existing Lists checkout now includes the merged CLI and approved input at `207d1bcee`. Its page lookup remains open as recorded above.

- 12:42:53 UTC · `harness build component EmptyState --goal 'Add an optional hint to EmptyState after its existing content. Preserve the rendered element and omit the hint when empty.' --budget-usd 5` — M1 real EmptyState inventory and resumable receipt. Exit 0, 0.0775 min.
- 12:43:19 UTC · `harness build page BenchmarkReadingQueue --goal 'Build a read-only reading queue with title and author rows. Show an empty state when there are no books.' --budget-usd 5` — M1 real reading queue inventory and resumable receipt. Exit 0, 0.0635 min.
- 12:43:23 UTC · `harness build feature BenchmarkSavedReading --goal 'Let a reader save a book, reopen the saved list and remove it. Keep saved books across reloads.' --budget-usd 12` — M1 real saved reading inventory and resumable receipt. Exit 0, 0.0634 min.
- 12:43:27 UTC · `harness build continue vzabsw75vs` — Resume saved EmptyState receipt through merged command. Exit 1, 0.0062 min.

## Generated Lists plans, 2 December

The two 14:29 UTC single-call runs used Claude Sonnet 5.5 at medium effort. The detail run cost $0.056970 and the index run cost $0.103396. The generator ran from the page name and matching design in a clean checkout at `ac6a666118b486f3afd1b7a450f1fcefe2316b1c`. Scoring used the final CLI output, including registry-derived data dependencies. The tables break down the earlier single call by scope. They provide a baseline for the three-step generator.

| Page                                                                                         | Found / reference visual parts | Extra visual parts | Found / reference uses | Extra uses | Found / reference data modules | Extra data modules |
| -------------------------------------------------------------------------------------------- | -----------------------------: | -----------------: | ---------------------: | ---------: | -----------------------------: | -----------------: |
| [List detail comparison](../../evidence/build-plans/scores/baseline/hub-list-detail-page.md) |                         4 / 16 |                 14 |                 1 / 21 |         21 |                        17 / 17 |                  4 |
| [Lists index comparison](../../evidence/build-plans/scores/baseline/hub-lists-page.md)       |                         3 / 10 |                  7 |                  1 / 9 |          8 |                        15 / 15 |                  6 |

The detail plan found the progress bar's exact rectangle under the new identity “Progress meter”. The index plan located the existing area tag within 0.994 crop IoU, called it “Scope label” and proposed building it. Both spatial correspondences appear alongside the strict unit matches.

### Single-call runs after the catalog change

The rerun found one extra data module per page, the mock fixture source. Both pages still missed direct visual uses, including seven of nine on the index. A generated identity can differ even when a human recognizes the same design element. For example, the model proposed a new progress meter at the reference bar's exact coordinates. [Peer review and source receipts](https://github.com/dafuga/harness/tree/fddba9252db75e187235f2fc4166a09c6ee072e2/specification/evidence/build-plans/generated)

| Page                                                                     | Scope  | Found | Missed | Extra | Reuse agreement |
| ------------------------------------------------------------------------ | ------ | ----: | -----: | ----: | --------------: |
| [List detail](../../evidence/build-plans/scores/hub-list-detail-page.md) | Data   |    17 |      0 |     1 |           17/17 |
| List detail                                                              | Main   |     2 |      3 |     7 |             2/2 |
| List detail                                                              | Shared |     4 |      7 |     9 |             2/4 |
| [Lists index](../../evidence/build-plans/scores/hub-lists-page.md)       | Data   |    15 |      0 |     1 |           15/15 |
| Lists index                                                              | Main   |     1 |      2 |     2 |             1/1 |
| Lists index                                                              | Shared |     3 |      4 |     4 |             2/3 |

The detail run cost $0.056350 and the index run cost $0.049676. Both used Claude Sonnet 5.5 at medium effort. Each had one model call.

### Reproduce the comparisons

Use a **separate evaluation checkout** at `0e876f9f5509ea84dda6e123c82c801bebf4474b` with dependencies available. Its historical Harness CLI renders the two handwritten plans without a model. Both plan JSON files and crop manifests at that revision match the frozen handwritten reference bytes. Run these two commands inside that checkout with its CLI on PATH.

```sh
harness build page HubListDetailPage --plan --json > /tmp/handwritten-list-detail.json
harness build page HubListsPage --plan --json > /tmp/handwritten-lists-index.json
```

In the scorer checkout, set `REFERENCE_ROOT` to the absolute path of that historical checkout and run the following commands. The saved generator receipts carry their model, cost, revision and per-image geometry. Each report includes a SHA-256 digest of all three inputs.

```sh
scores=test/support/build-plan-scores
crops="$REFERENCE_ROOT/specification/evidence/build-plans"
bun scripts/score-build-plan.ts --reference /tmp/handwritten-list-detail.json --reference-crops "$crops/list-detail/crops.json" --generated "$scores/baseline/hub-list-detail-page.run.json"
bun scripts/score-build-plan.ts --reference /tmp/handwritten-lists-index.json --reference-crops "$crops/lists-index/crops.json" --generated "$scores/baseline/hub-lists-page.run.json"
```

To repeat the later pair, supply the corresponding frozen generator receipt as `--generated`. [Detail receipt](https://github.com/dafuga/harness/blob/fddba9252db75e187235f2fc4166a09c6ee072e2/specification/evidence/build-plans/generated/detail/run.json) · [Index receipt](https://github.com/dafuga/harness/blob/fddba9252db75e187235f2fc4166a09c6ee072e2/specification/evidence/build-plans/generated/index/run.json)

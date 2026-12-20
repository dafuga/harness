# PlanFactory Coverage Report (`gmqc2p`)

Audited on `origin/main` (`68578229ab4`). Refs `dafuga/harness#2293`.

## Artifact & Approval Status

- Spec: `designs/factories/PlanFactory/factory.json` (valid via `validateFactorySpec`)
- Design approval: `designs/factories/PlanFactory/approved.json` **matches** (`4d33fad4d9b`, SHA `53ede8cda578`)
- Plan approval: `output/build-plans/factories/PlanFactory/approved.json` **matches** (`fee8c76b54b`, SHA `4011b2cd87c2`, planHash `3e2e4bcb8419`)
- Review assets: `sheet.png`, `plan-table.png`, `plan-table.phone.png` present
- Built receipt: `output/built-factories/PlanFactory/receipt.json` **missing**
- `package.json` `files`: spec **no**, built steps **no**
- Flows: `plan-run`, `mock-replay`, `budget-stop`, `follow-approval`

## CLI Dispatch Distinction

- `harness plan factory <name>` (`src/commands/development-tooling/factory-command/registerFactoryPlan.ts`) calls `runFactoryPlan` -> `runCommandLine('FactoryPlanFactory', ...)`, using host step handlers defined inline in `factoryPlanRunner.ts`.
- `designs/factories/PlanFactory` is the separate 15-step **UI planning factory** (Milestone 2: `infer-data`, `plan-sections`, `plan-shared`, `select-and-crop`, `review-crops`, `plan-change-fit`, `save-plan`, `review-parts-sheet`, `check-tables-and-pictures`, `publish-run`, `mark-shared-registry`, `post-review`).
- `FactoryPlanFactory` has 6 code steps (`read-approved-design`, `synthesize-parts`, `write-contracts-judge-rows`, `reconcile-registry-check-coverage`, `emit-plan-review-sheets`, `commit-request-approval`) and no `output/built-factories/FactoryPlanFactory/steps` directory.

## Per-Step Coverage (15/15 parts, 45/45 verdicts)

| Step                        | Kind   | Unit ID                                         | Rows | Lanes                                          | Declared Outside Actions                            |
| --------------------------- | ------ | ----------------------------------------------- | ---: | ---------------------------------------------- | --------------------------------------------------- |
| `check-inputs`              | `code` | `adapter.planfactory-check-inputs`              |    3 | call:1, cli:1, failure:1                       | `read-recorded-replies`                             |
| `find-rework`               | `code` | `adapter.planfactory-find-rework`               |    3 | call:2, failure:1                              | `tracker-read`                                      |
| `load-and-capture`          | `code` | `adapter.planfactory-load-and-capture`          |    2 | call:1, failure:1                              | `read-design`, `playwright-capture`                 |
| `infer-data`                | `ai`   | `service.planfactory-infer-data`                |    3 | ai-replay:3                                    | `model-call`                                        |
| `plan-sections`             | `ai`   | `service.planfactory-plan-sections`             |    3 | ai-replay:3                                    | `model-call`                                        |
| `plan-shared`               | `ai`   | `service.planfactory-plan-shared`               |    3 | ai-replay:3                                    | `model-call`                                        |
| `select-and-crop`           | `ai`   | `service.planfactory-select-and-crop`           |    3 | ai-replay:3                                    | `model-call`                                        |
| `review-crops`              | `ai`   | `service.planfactory-review-crops`              |    3 | ai-replay:3                                    | `model-call`                                        |
| `plan-change-fit`           | `ai`   | `service.planfactory-plan-change-fit`           |    3 | ai-replay:3                                    | `model-call`                                        |
| `save-plan`                 | `code` | `adapter.planfactory-save-plan`                 |    2 | call:1, failure:1                              | `read-design`, `write-plan-files`                   |
| `review-parts-sheet`        | `ai`   | `service.planfactory-review-parts-sheet`        |    3 | ai-replay:3                                    | `model-call`                                        |
| `check-tables-and-pictures` | `ai`   | `service.planfactory-check-tables-and-pictures` |    3 | ai-replay:3                                    | `model-call`                                        |
| `publish-run`               | `code` | `adapter.planfactory-publish-run`               |    4 | call:2, transition:1, failure:1                | `git-commit-local`                                  |
| `mark-shared-registry`      | `code` | `adapter.planfactory-mark-shared-registry`      |    3 | call:2, failure:1                              | `registry-push`                                     |
| `post-review`               | `code` | `adapter.planfactory-post-review`               |    4 | call:1, failure:1, transition:1, flow-replay:1 | `review-ref-push`, `tracker-flag`, `tracker-follow` |

## Outside Actions & Model Configuration

- `unwiredOutsideActions`: `["model-call"]` (`isOutsideActionWired` matches `model-call:*` with a colon, not bare `model-call`; AI calls are injected separately via `deps.model`)
- `findMissingAdapters`: skipped because `spec.app` is omitted
- All 8 AI steps declare `muse-ember-1.1:medium` first with ladder `["muse-ember-1.1:medium", "claude-haiku-5-5:max", "claude-sonnet-5-5:medium"]`.

## Proof Results

- `bun run dev -- test factory PlanFactory --mock --json`: **passed** (`15/15` parts, `45/45` verdicts: call:10, cli:1, failure:7, ai-replay:24, transition:2, flow-replay:1; `paidCalls: 0`, `costUsd: 0`).
- `bun scripts/check-test-factory.ts --factory PlanFactory --mode mock --json`: **passed** (`paidCalls: 0`, `costUsd: 0`).
- `bun run test:unit -- test/factory-plan.test.ts`: **9/9 passed**.
- `bun run test:unit -- test/factory-four-tool-audit.test.ts`: **10/10 passed** (includes `PlanFactory` spec, 1:1 plan parts, built step files, approval hashes, and `FactoryPlanFactory` separation).

## Existing Tests

- `test/factory-plan.test.ts` (tests `runFactoryPlan` / `FactoryPlanFactory`: approval gating, parallel contract calls, reply validation, registry promotion, re-approval diffs)
- `test/commands/development-tooling/plan-factory.e2e.test.ts` (DoorLock mock E2E, desktop/phone review table sheet, shared module grouping)
- `test/commands/development-tooling/plan-factory-shared.test.ts`
- `test/factory-switch-gaps.test.ts` (imports built `PlanFactory/steps/load-and-capture`)
- `test/shared-check-test-factory.test.ts` (verifies live-evidence guard against `PlanFactory`)

## Gaps & Follow-Ups

1. `PlanFactory` is omitted from `package.json` `files` (spec and built steps), unlike `UIPlanFactory` and `FactoryPlanFactory`.
2. `output/built-factories/PlanFactory/receipt.json` is missing.
3. All 8 AI steps declare bare `model-call`, which `unwiredOutsideActions` flags because it expects `model-call:<target>`.
4. `spec.app` is omitted, so `findMissingAdapters` short-circuits.
5. `budget-stop` and `follow-approval` flows have no dedicated end-to-end replay test beyond individual step judge rows.

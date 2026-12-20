# TestFactory Coverage Report (`gmqc2p`)

Read-only audit on `origin/main` (`68578229ab4`). Refs `dafuga/harness#2293`.

> **Ownership boundary:** `TestFactory` and test routing are owned by `70v4h3` (open PRs `#2605`, `#2613`, `#2616`, `#2619`, `#2620`). This report makes **no changes** to `TestFactory`.

## Artifact & Approval Status

- Spec: `designs/factories/TestFactory/factory.json` (valid via `validateFactorySpec`)
- Design approval: `designs/factories/TestFactory/approved.json` **DRIFT**
  - Pinned commit: `5c8ad0ce1c4` (SHA `4a095cbaa223`)
  - Current `factory.json` SHA: `684dfd2df631`
  - Cause: commit `7cc62d0dd00` (`#1574`) added outside action `run-target-factory` and attached it to `run-target-steps` without updating `approved.json`.
- Plan approval: `output/build-plans/factories/TestFactory/approved.json` **matches** (`c95cc006aa3`, SHA `a3eb2c3af598`, planHash `33450d15529d`)
- Review assets: `sheet.png`, `plan-table.png`, `plan-table.phone.png` present
- Built receipt: `output/built-factories/TestFactory/receipt.json` **missing**
- `package.json` `files`: spec **yes**, built steps **yes**
- Flows: `mock-test`, `ai-test`

## CLI Dispatch

- `harness test factory <name>` (`src/commands/development-tooling/BuildCommand.ts:183`) calls `replayJudgeBuiltFactory(name, { root: process.cwd() })` directly. It does **not** invoke `TestFactory`, does **not** pass `upstreamOutputs` (no `__upstream_seam__` check), and does **not** check `approved.json` SHA-256 hashes.
- `harness test page|component <path>` (`BuildCommand.ts:151`) runs `runUiModuleTests` and then dispatches `runFactory('TestFactory', { flow: 'mock-test', mock: true, ... })`.
- `bun scripts/check-test-factory.ts` calls `runTestFactoryGate` via `TestFactory` (`mock-test` and optionally `ai-test` on `muse-ember-1.1`).

## Per-Step Coverage (8/8 parts, 28/28 verdicts)

| Step                   | Kind   | Unit ID                                    | Rows | Lanes                                          | Declared Outside Actions                    |
| ---------------------- | ------ | ------------------------------------------ | ---: | ---------------------------------------------- | ------------------------------------------- |
| `load-target`          | `code` | `adapter.testfactory-load-target`          |    2 | call:1, failure:1                              | `read-target-files`                         |
| `prepare-env`          | `code` | `service.testfactory-prepare-env`          |    4 | call:2, failure:2                              | none                                        |
| `run-target-steps`     | `code` | `adapter.testfactory-run-target-steps`     |    5 | call:2, transition:1, failure:2                | `read-target-files`, `run-target-factory`   |
| `check-handoff-seams`  | `code` | `service.testfactory-check-handoff-seams`  |    3 | call:2, failure:1                              | none                                        |
| `run-baseline-compare` | `code` | `adapter.testfactory-run-baseline-compare` |    5 | call:4, failure:1                              | `run-baseline-command`, `read-target-files` |
| `diagnose-failures`    | `ai`   | `service.testfactory-diagnose-failures`    |    3 | ai-replay:3                                    | `model-spend`                               |
| `render-result-sheet`  | `code` | `adapter.testfactory-render-result-sheet`  |    2 | call:1, failure:1                              | `write-test-artifacts`                      |
| `gate-exit`            | `code` | `service.testfactory-gate-exit`            |    4 | call:1, failure:1, transition:1, flow-replay:1 | none                                        |

## Outside Actions & Model Configuration

- `unwiredOutsideActions`: `[]` (all 5 declared actions are wired in `factoryRunAdapterRegistry.ts`)
- `findMissingAdapters`: skipped because `spec.app` is omitted
- `diagnose-failures` `modelLadder` contains double effort suffixes on fallback rungs: `["muse-ember-1.1:medium", "claude-haiku-5-5:max:max", "claude-sonnet-5-5:medium:medium"]` (the `model` string itself embeds `:max`/`:medium` while `effort` also carries it).

## Proof Results

- `bun run dev -- test factory TestFactory --mock --json`: **passed** (`8/8` parts, `28/28` verdicts: call:13, failure:9, ai-replay:3, transition:2, flow-replay:1; `paidCalls: 0`, `costUsd: 0`).
- `bun scripts/check-test-factory.ts --factory TestFactory --mode mock --json`: **passed** (`paidCalls: 0`, `costUsd: 0`).
- `bun run test:unit -- test/shared-check-test-factory.test.ts`: **4/5 passed** (`changedFactories`, `testFactoryChecks`, `checkPlan`, `runTestFactoryGate`); `CLI exits 0 for passing factory and 1 for missing factory` timed out at the default 5000ms timeout (10758ms under load; two `bun` subprocess spawns without an explicit timeout).

## Existing Tests

- `test/shared-check-test-factory.test.ts` (`changedFactories`, `testFactoryChecks`, `checkPlan` integration, `runTestFactoryGate` Ember/budget/fail-closed guards, CLI exit codes)
- `test/factory-switch-gaps.test.ts` (`#1564`: delegates to `run-target-factory`, executes real `DesignFactory` steps, catches planted seam mismatch)
- `test/factory-call-factory-run.test.ts` (`call-factory` parent-child verdict propagation)
- `test/commands/development-tooling/factory-routing.test.ts` (`package.json` `files` check)

## Gaps & Follow-Ups (for `70v4h3` / lead review)

1. `designs/factories/TestFactory/approved.json` needs re-approval for the `#1574` `run-target-factory` addition.
2. `diagnose-failures` fallback `modelLadder` entries embed effort inside `model` (`claude-haiku-5-5:max:max`, `claude-sonnet-5-5:medium:medium`).
3. `output/built-factories/TestFactory/receipt.json` is missing.
4. `harness test factory <name>` bypasses `TestFactory`, `upstreamOutputs` seam checks, and `approved.json` SHA checks.
5. `spec.app` is omitted, so `findMissingAdapters` short-circuits.

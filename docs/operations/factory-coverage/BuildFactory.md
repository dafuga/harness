# BuildFactory Coverage Report (`gmqc2p`)

Audited on `origin/main` (`68578229ab4`). Refs `dafuga/harness#2293`.

## Artifact & Approval Status

- Spec: `designs/factories/BuildFactory/factory.json` (valid via `validateFactorySpec`)
- Design approval: `designs/factories/BuildFactory/approved.json` **matches** (`3f46b96ba95`, SHA `ef7d1ce4d275`)
- Plan approval: `output/build-plans/factories/BuildFactory/approved.json` **matches** (`36cc2f27768`, SHA `0512ed3c754f`, planHash `200329a0c328`)
- Review assets: `sheet.png`, `plan-table.png`, `plan-table.phone.png`, `build-sheet.png`, `build-sheet.phone.png` present
- Built receipt: `output/built-factories/BuildFactory/receipt.json` **present** (`mode: "LIVE"`, `status: "complete"`, `paidCalls: 12`, `costUsd: 0.08045065`, `waves: 16`, `steps: 16`, `failed: []`)
- `package.json` `files`: spec **no**, built steps **no**
- Flows: `main`

## CLI Dispatch Distinction

- `harness build factory <name>` (`src/commands/development-tooling/factory-command/registerFactoryBuild.ts`) calls `runFactoryBuild` -> `runCommandLine('FactoryBuildFactory', ...)`, using host step handlers defined inline in `factoryBuildRunner.ts`.
- `designs/factories/BuildFactory` is the separate 16-step **UI/feature wave builder factory**, including `call-factory` steps targeting `ModuleUnitTestFactory` (`mock`) and `TestFactory` (`mock`, `live`).
- `FactoryBuildFactory` has 4 code steps (`check-approvals`, `prepare-waves`, `build-and-judge`, `record-and-review`) and no `output/built-factories/FactoryBuildFactory/steps` directory.

## Per-Step Coverage (16/16 parts, 42/42 verdicts)

| Step                       | Kind           | Unit ID                                         | Rows | Lanes                                                 | Declared Outside Actions                                                                         |
| -------------------------- | -------------- | ----------------------------------------------- | ---: | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `validate-request`         | `code`         | `service.buildfactory-validate-request`         |    2 | call:1, failure:1                                     | none                                                                                             |
| `resolve-build-item`       | `code`         | `adapter.buildfactory-resolve-build-item`       |    2 | call:1, failure:1                                     | `fs:read-plan`                                                                                   |
| `prepare-task-build`       | `code`         | `adapter.buildfactory-prepare-task-build`       |    3 | call:1, transition:1, failure:1                       | `git:create-build-branch`                                                                        |
| `write-receipt`            | `code`         | `adapter.buildfactory-write-receipt`            |    2 | call:1, failure:1                                     | `fs:write-build-json`                                                                            |
| `settle-registry-parts`    | `code`         | `adapter.buildfactory-settle-registry-parts`    |    3 | call:2, failure:1                                     | `registry:settle-parts`                                                                          |
| `prepare-judge`            | `code`         | `adapter.buildfactory-prepare-judge`            |    2 | call:1, failure:1                                     | `judge:prepare`                                                                                  |
| `plan-dependency-waves`    | `code`         | `service.buildfactory-plan-dependency-waves`    |    2 | call:1, failure:1                                     | none                                                                                             |
| `queue-wave-contracts`     | `code`         | `adapter.buildfactory-queue-wave-contracts`     |    3 | call:1, transition:1, failure:1                       | `fs:write-build-json`                                                                            |
| `generate-part`            | `ai`           | `service.buildfactory-generate-part`            |    3 | ai-replay:3                                           | `fs:write-part`                                                                                  |
| `run-module-unit-tests`    | `call-factory` | `adapter.buildfactory-run-module-unit-tests`    |    2 | call:1, failure:1                                     | `factory:run-module-unit-tests`                                                                  |
| `test-and-eye-review-part` | `ai`           | `service.buildfactory-test-and-eye-review-part` |    3 | ai-replay:3                                           | `test:run-part-tester`                                                                           |
| `land-wave-parts`          | `code`         | `adapter.buildfactory-land-wave-parts`          |    3 | call:1, transition:1, failure:1                       | `git:commit-wave-parts`                                                                          |
| `note-wave`                | `code`         | `adapter.buildfactory-note-wave`                |    2 | call:1, failure:1                                     | `fs:write-build-json`                                                                            |
| `requeue-blamed-children`  | `code`         | `adapter.buildfactory-requeue-blamed-children`  |    2 | call:1, failure:1                                     | `queue:requeue-blamed-children`                                                                  |
| `run-test-factory`         | `call-factory` | `adapter.buildfactory-run-test-factory`         |    3 | call:2, failure:1                                     | `factory:run-test-factory`                                                                       |
| `record-outcome`           | `code`         | `adapter.buildfactory-record-outcome`           |    5 | call:1, cli:1, failure:1, transition:1, flow-replay:1 | `fs:write-build-outcome`, `fs:write-build-sheet`, `fs:write-build-json`, `git:push-build-branch` |

## Outside Actions & Model Configuration

- `unwiredOutsideActions`: `["registry:settle-parts", "judge:prepare", "factory:run-module-unit-tests", "test:run-part-tester", "factory:run-test-factory"]`.
  - `factory:*` actions are handled by `call-factory` steps via `deps.callFactory`.
  - `registry:settle-parts`, `judge:prepare`, and `test:run-part-tester` do not match the names registered in `EXTENDED_HANDLERS` (`registry:update`, `part-tester:run`).
- `findMissingAdapters`: skipped because `spec.app` is omitted.
- AI steps (`generate-part`, `test-and-eye-review-part`) both target `muse-ember-1.1:medium`.

## Proof Results

- `bun run dev -- test factory BuildFactory --mock --json`: **passed** (`16/16` parts, `42/42` verdicts: call:16, cli:1, failure:14, ai-replay:6, transition:4, flow-replay:1; `paidCalls: 0`, `costUsd: 0`).
- `bun scripts/check-test-factory.ts --factory BuildFactory --mode mock --json`: **passed** (`paidCalls: 0`, `costUsd: 0`).
- `bun run test:unit -- test/factory-build.test.ts`: **9/9 passed**.
- `bun run test:unit -- test/factory-four-tool-audit.test.ts`: **10/10 passed** (includes `BuildFactory` spec, 1:1 plan parts, built step files, approval hashes, and `FactoryBuildFactory` separation).

## Existing Tests

- `test/factory-build.test.ts` (tests `runFactoryBuild` / `FactoryBuildFactory`: prompt shape, wave order, approval refusals, retry/no-code handling, judge rows, failure tracker issue)
- `test/commands/development-tooling/build-factory.e2e.test.ts` (DoorLock mock E2E, `runs.jsonl`, PR opening/rebuild/error handling)
- `test/factory-build-seams.test.ts` (upstream object-vs-array seam mismatch check, `outsideActionFamilies`, Ember cap)
- `test/factory-call-factory-run.test.ts` (`call-factory` composition for `ModuleUnitTestFactory` and `TestFactory`)

## Gaps & Follow-Ups

1. `BuildFactory` is omitted from `package.json` `files` (spec and built steps), unlike `UIBuildFactory` and `FactoryBuildFactory`.
2. Three non-`call-factory` outside actions (`registry:settle-parts`, `judge:prepare`, `test:run-part-tester`) are not registered under those names in `factoryRunAdapterRegistry.ts`.
3. `spec.app` is omitted, so `findMissingAdapters` short-circuits.

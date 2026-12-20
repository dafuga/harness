# DesignFactory Coverage Report (`gmqc2p`)

Audited on `origin/main` (`68578229ab4`). Refs `dafuga/harness#2293`.

## Artifact & Approval Status

- Spec: `designs/factories/DesignFactory/factory.json` (valid via `validateFactorySpec`)
- Design approval: `designs/factories/DesignFactory/approved.json` **matches** (`93f3418c26d`, SHA `0c34d7f88af4`)
- Plan approval: `output/build-plans/factories/DesignFactory/approved.json` **matches** (`5fafdde4b9c`, SHA `7b91afc0c138`, planHash `89daa2373bd6`)
- Review assets: `sheet.png`, `plan-table.png`, `plan-table.phone.png` present
- Built receipt: `output/built-factories/DesignFactory/receipt.json` **missing**
- `package.json` `files`: spec **yes**, built steps **yes**
- Flows: `design`, `approve`, `mock`

## CLI Dispatch

- Command: `harness design factory <name>` (`src/commands/planning-collaboration/design-command/registerFactoryDesign.ts`)
- Runtime path: `runDesignViaFactory` -> `runFactory('DesignFactory', ...)` (`factoryDesignViaFactory.ts`)
- `--approve <commit>` calls `approveFactoryDesign` directly instead of executing `DesignFactory`'s `approve` flow (`record-approval`).
- Legacy `--legacy` flag is rejected.

## Per-Step Coverage (9/9 parts, 48/48 verdicts)

| Step              | Kind   | Unit ID                                 | Rows | Lanes                                                       | Declared Outside Actions                         |
| ----------------- | ------ | --------------------------------------- | ---: | ----------------------------------------------------------- | ------------------------------------------------ |
| `read-brief`      | `code` | `adapter.designfactory-read-brief`      |    7 | call:3, failure:4                                           | `fs:read-brief`, `tracker:read-item`             |
| `draw-factory`    | `ai`   | `service.designfactory-draw-factory`    |    6 | ai-replay:3, failure:3                                      | `model-call:sonnet`, `fs:write-design-dir`       |
| `self-check`      | `code` | `service.designfactory-self-check`      |    4 | call:2, failure:2                                           | none                                             |
| `fix-factory`     | `ai`   | `service.designfactory-fix-factory`     |   11 | ai-replay:3, transition:1, flow-replay:2, failure:4, call:1 | `model-call:sonnet`, `fs:write-design-dir`       |
| `draw-sheet`      | `code` | `adapter.designfactory-draw-sheet`      |    2 | call:1, failure:1                                           | `render:headless-browser`, `fs:write-design-dir` |
| `commit-design`   | `code` | `adapter.designfactory-commit-design`   |    4 | call:1, failure:2, transition:1                             | `git:read`, `git:commit`                         |
| `ask-review`      | `code` | `adapter.designfactory-ask-review`      |    5 | call:2, failure:3                                           | `tracker:comment`                                |
| `write-receipt`   | `code` | `adapter.designfactory-write-receipt`   |    3 | call:1, failure:2                                           | `fs:write-design-dir`                            |
| `record-approval` | `code` | `adapter.designfactory-record-approval` |    6 | call:1, failure:3, transition:1, flow-replay:1              | `git:read`, `fs:write-design-dir`                |

## Outside Actions & Model Configuration

- `unwiredOutsideActions`: `[]` (all 8 declared actions are wired)
- `findMissingAdapters`: skipped because `spec.app` is omitted
- AI steps (`draw-factory`, `fix-factory`): still declare `claude-sonnet-5-5:medium` with `fallbackOrder: ["claude-sonnet-5-5"]` and no `modelLadder` (no `muse-ember-1.1` rung in `factory.json`). Runtime caps/routes via `model` / `maxModel`.
- `factoryDesignViaFactory.ts` wraps `modelCaller` responses in `{ field0: data }` for `claude-*` models and `{ 'factory.json': data }` for others.

## Proof Results

- `bun run dev -- test factory DesignFactory --mock --json`: **passed** (`9/9` parts, `48/48` verdicts: call:12, failure:24, transition:3, ai-replay:6, flow-replay:3; `paidCalls: 0`, `costUsd: 0`).
- `bun scripts/check-test-factory.ts --factory DesignFactory --mode mock --json`: **passed** (`paidCalls: 0`, `costUsd: 0`).
- `bun run test:unit -- test/factory-design.test.ts`: **14/14 passed**.
- `bun run test:unit -- test/factory-four-tool-audit.test.ts`: **10/10 passed** (includes `DesignFactory` spec, 1:1 plan parts, built step files, approval hashes, `approve` flow, and `package.json` `files`).

## Existing Tests

- `test/factory-design.test.ts` (validation, diagrams, brief bounds, self-fix loop, budget/failure, mock safety, AI ladder sheet rendering)
- `test/factory-design-switch.test.ts` (`--legacy` rejection, `runDesignViaFactory` mock run, `draw-factory` reply envelope validation, project fixture replay)
- `test/commands/planning-collaboration/design-factory.e2e.test.ts` (DoorLock mock E2E, sheet SVG layout, commit guards, `approveFactoryDesign` staleness)
- `test/factory-switch-gaps.test.ts` (`runTargetFactoryAction` executes real built `DesignFactory` steps)
- `test/commands/development-tooling/factory-routing.test.ts` (`package.json` `files` check)

## Gaps & Follow-Ups

1. `designs/factories/DesignFactory/factory.json` still describes and declares `claude-sonnet-5-5` instead of the Ember-first `modelLadder`.
2. `output/built-factories/DesignFactory/receipt.json` is missing.
3. `--approve` bypasses `DesignFactory`'s built `record-approval` flow.
4. `spec.app` is omitted, so `findMissingAdapters` short-circuits.

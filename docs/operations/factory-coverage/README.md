# Four Build Tool Coverage Audit (`gmqc2p`)

Read-only audit and offline proof for the four built factory tools on `origin/main` (`68578229ab4`). Refs `dafuga/harness#2293`, parent tracker `2dc1pv`.

`TestFactory` and routing were **not modified** (`70v4h3` owns TestFactory/routing). No paid API calls, image generation, deploys, workers, or shared checks were run.

## Summary Matrix

| Tool                                | Spec Valid | Design Approved                      | Plan Approved         | Built Steps | Judge Rows | Offline Replay (`harness test factory --mock`) | `check-test-factory --mode mock` | Built Receipt                           | Shipped in `package.json` `files` |
| ----------------------------------- | ---------- | ------------------------------------ | --------------------- | ----------- | ---------- | ---------------------------------------------- | -------------------------------- | --------------------------------------- | --------------------------------- |
| [DesignFactory](./DesignFactory.md) | Yes        | Match (`93f3418c26d`)                | Match (`5fafdde4b9c`) | 9/9         | 48/48      | Passed (`0` paid, `$0`)                        | Passed (`0` paid, `$0`)          | Missing                                 | Yes                               |
| [PlanFactory](./PlanFactory.md)     | Yes        | Match (`4d33fad4d9b`)                | Match (`fee8c76b54b`) | 15/15       | 45/45      | Passed (`0` paid, `$0`)                        | Passed (`0` paid, `$0`)          | Missing                                 | No                                |
| [BuildFactory](./BuildFactory.md)   | Yes        | Match (`3f46b96ba95`)                | Match (`36cc2f27768`) | 16/16       | 42/42      | Passed (`0` paid, `$0`)                        | Passed (`0` paid, `$0`)          | Present (`LIVE`, `complete`, `$0.0805`) | No                                |
| [TestFactory](./TestFactory.md)     | Yes        | **Drift** (`5c8ad0ce1c4` vs `#1574`) | Match (`c95cc006aa3`) | 8/8         | 28/28      | Passed (`0` paid, `$0`)                        | Passed (`0` paid, `$0`)          | Missing                                 | Yes                               |

Total offline replay coverage: **48/48 built steps**, **163/163 judge-row verdicts passed**, **0 paid calls**, **$0**.

## CLI Dispatch Map

| CLI Command                           | Actual Execution Path                                                    | Notes                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `harness design factory <name>`       | `runDesignViaFactory` -> `runFactory('DesignFactory')`                   | `--approve` calls `approveFactoryDesign` directly instead of `DesignFactory`'s `approve` flow.        |
| `harness plan factory <name>`         | `runFactoryPlan` -> `runCommandLine('FactoryPlanFactory')`               | Distinct from `designs/factories/PlanFactory` (15-step UI planner).                                   |
| `harness build factory <name>`        | `runFactoryBuild` -> `runCommandLine('FactoryBuildFactory')`             | Distinct from `designs/factories/BuildFactory` (16-step UI/feature builder).                          |
| `harness test factory <name>`         | `replayJudgeBuiltFactory(name)`                                          | Does **not** invoke `TestFactory`; skips `upstreamOutputs` seam check and `approved.json` SHA checks. |
| `harness test page\|component <path>` | `runUiModuleTests` -> `runFactory('TestFactory', { flow: 'mock-test' })` | Runs `TestFactory` offline with `$0` cost.                                                            |
| `bun scripts/check-test-factory.ts`   | `runTestFactoryGate` -> `TestFactory` (`mock-test` / `ai-test`)          | Enforces Ember `muse-ember-1.1`, budget cap, and fail-closed guards.                                  |

## Cross-Cutting Findings

1. **`TestFactory` design approval drift**: `designs/factories/TestFactory/factory.json` was edited in `7cc62d0dd00` (`#1574`) to add `run-target-factory` and wire it into `run-target-steps`, leaving `designs/factories/TestFactory/approved.json` pinned to `5c8ad0ce1c4` (`4a095cbaa223` vs actual `684dfd2df631`). Not edited here (`70v4h3` owns `TestFactory`).
2. **`findMissingAdapters` short-circuit**: All four `factory.json` files omit `app`, so `findMissingAdapters(spec.app ?? '', ...)` returns `undefined` early instead of checking declared outside actions.
3. **Offline replay limitations**: `harness test factory <name> --mock` validates saved per-step `samples.json` against `judge-rows.json`, but does not pass `upstreamOutputs` (no `__upstream_seam__` check) or verify `approved.json` SHA-256 hashes.
4. **Packaging asymmetry**: `package.json` `files` ships `DesignFactory` and `TestFactory` specs/steps (plus `UIDesignFactory`, `UIPlanFactory`, `UIBuildFactory`, `FactoryPlanFactory`, `FactoryBuildFactory`), but omits `PlanFactory` and `BuildFactory`.
5. **Missing built receipts**: Only `BuildFactory` commits `output/built-factories/<Name>/receipt.json`; `DesignFactory`, `PlanFactory`, and `TestFactory` commit only `steps/`.

## Proof Commands Run

- `bun run dev -- test factory <Name> --mock --json` for all four factories (48/48 parts, 163/163 verdicts, `paidCalls: 0`, `costUsd: 0`).
- `bun scripts/check-test-factory.ts --factory <Name> --mode mock --json` for all four factories (`passed: true`, `paidCalls: 0`, `costUsd: 0`).
- `bun run test:unit -- test/factory-design.test.ts`: **14/14 passed**.
- `bun run test:unit -- test/factory-plan.test.ts`: **9/9 passed**.
- `bun run test:unit -- test/factory-build.test.ts`: **9/9 passed**.
- `bun run test:unit -- test/factory-four-tool-audit.test.ts`: **10/10 passed** (741ms).
- `bun run test:unit -- test/shared-check-test-factory.test.ts`: **4/5 passed**, 1 timed out at default 5000ms (`CLI exits 0 for passing factory and 1 for missing factory`, took 10758ms under load; not modified because `TestFactory` / shared checks are owned by `70v4h3`).

# Fine-grained module contracts

## Overview

Tracker item `tzqtn02ecb` records the Harbor and Harness contract breakdown. The 477 existing
Harbor unit contracts live in [Harbor PR #77](https://github.com/dafuga/harbor-app/pull/77) and the
earlier unit-contract PRs.

The Harness bundles record expected behavior for units registered at `83459c73e3`. Each contract
names a unit and its main symbol. Each state has a stable ID, a test title, and an assertion recipe
with its fixture and observable result. The `skipped` entries explain which proof applies to
types, styles, migrations, native tools, and other units outside the example test lane.

| Wave              | Contracts | States | Skipped | Author                                     |
| ----------------- | --------: | -----: | ------: | ------------------------------------------ |
| [H1](wave-1.json) |        59 |    279 |       1 | Sonnet 5.5                                 |
| [H2](wave-2.json) |        80 |    512 |       0 | Sonnet 5.5, updated by Codex Sol           |
| [H3](wave-3.json) |       122 |    939 |       6 | Sonnet 5.5                                 |
| [H4](wave-4.json) |       117 |    825 |      18 | Sonnet 5.5                                 |
| [H5](wave-5.json) |       112 |    343 |      16 | Codex Sol and 9 recovered Sonnet contracts |
| [H6](wave-6.json) |       101 |    246 |      24 | Codex Sol                                  |
| [H7](wave-7.json) |        27 |     55 |      47 | Codex Sol                                  |
| [H8](wave-8.json) |       193 |    970 |       3 | Sonnet 5.5                                 |
| Total             |       811 |  4,169 |     115 |                                            |

Of the 2,640 active units in the pinned registry, 2,056 already appear in a checked-in scenario.
The module coordinator's earlier contracts account for 152 more, and these waves account for
the remaining 432. The waves also include units already referenced by a broader scenario.

## Acceptance criteria

- Every active unit at the pinned revision maps to a scenario, a peer contract, or one of the
  seven wave entries.
- Each wave entry has a unique unit ID. Each executable recipe has a stable state ID and an
  assertion. Each disposition names the applicable proof.
- Worker-ready contracts generate valid jobs targeting Codex Luna medium without calling a
  provider during the verification.

## Dependencies

The coordinator receives the 545 root Vitest contracts as input arrays. The
[verification lane index](verification-lanes.json) identifies the other 73 contracts. Hub,
Desktop, Reports and Relay tests use their workspace runners. Browser jobs use the headless
runner on the approved browser host, with the existing viewport and screenshot fixture. Reuse
the owning test state when one already exercises the described behavior. Use synthetic inputs
and fake provider ports in worker fixtures.

## Verification

Validate assignment coverage and state IDs against the pinned registry. Generate the headless
jobs and scenarios in a disposable fixture and read back their routes. Run the focused Harness
check on the committed archive.

Tracker records the review samples, corrections and implementation gaps. The Hub computer
details and provider preference need fixture cases in their existing Home browser suite.
HubDockChat declares the question prop as `tasks` while the component binding and its caller
use `asks`. The recipes record expected outcomes for future module jobs. Those jobs deliver
the resulting tests, screenshots and verification records.

## Review

Each contract gets one review pass, by Claude Opus 5.5 or by Gemini Neon, not both (Daniel,
29 November 2026). A reviewed contract carries a `review` object with the reviewer, model, date,
verdict, the source commit it was checked against and the packet `contract_sha256`.

- `status: "review-complete"` with `readyForKits: true` means the contract passed and kits may
  include it now.
- `status: "returned-to-writer"` with `readyForKits: false` lists the exact `repairs` the
  contract writer must make before a fresh review.

Opus has reviewed 230 contracts in H1 to H4 against `7fc26f6d8f`: the first 50-contract packet
and the 180-contract held packet. Each failed contract went back to a Sonnet 5.5 writer. The
writer replaced it with a repaired contract, which then got a fresh Opus review. A repaired
contract's `review` adds `repairedBy` and `replaces_contract_sha256`. All 230 are now review-complete and ready for kits. Two of them took three repair rounds.

## Performance

Worker verification uses a representative fixture workload for each executable unit, such as
one pinned snapshot read or one render of a populated Home state. The owning test records
latency and process memory with its revision and fixture provenance. Browser cases record
navigation timing and renderer memory on the registered viewport matrix.

## Wave 8

Wave 8 covers the 196 active units at `22b81eab64` that had no scenario, peer contract, or wave
entry. Sonnet 5.5 sessions wrote them and separate Sonnet 5.5 sessions reviewed them (Daniel,
30 November 2026). The first review passed 189 of 196 entries, and the other 7 passed a fresh
review after repair. Opus 5.5 spot-checked 19 random passing contracts: 18 passed. The failed one
and one with a missing import path were repaired and passed another Sonnet review. The reviews
read the source and ran no test suites. Each `review.contract_sha256` is the SHA-256 of the
contract without its `review` key, as compact JSON with sorted keys.

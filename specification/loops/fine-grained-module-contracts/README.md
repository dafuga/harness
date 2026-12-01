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
| [H1](wave-1.json) |        59 |    372 |       1 | Sonnet 5.5                                 |
| [H2](wave-2.json) |        80 |    577 |       0 | Sonnet 5.5, updated by Codex Sol           |
| [H3](wave-3.json) |       122 |  1,067 |       6 | Sonnet 5.5                                 |
| [H4](wave-4.json) |       117 |    857 |      18 | Sonnet 5.5                                 |
| [H5](wave-5.json) |       112 |    347 |      16 | Codex Sol and 9 recovered Sonnet contracts |
| [H6](wave-6.json) |       101 |    247 |      24 | Codex Sol                                  |
| [H7](wave-7.json) |        27 |     59 |      47 | Codex Sol                                  |
| [H8](wave-8.json) |       193 |    970 |       3 | Sonnet 5.5                                 |
| Total             |       811 |  4,496 |     115 |                                            |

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

The [verification lane index](verification-lanes.json) lists the 221 H1 to H7 contracts that need a
workspace or browser runner. The other contracts use root Vitest. Hub, Desktop, Planning, Reports,
Relay and Remote tests use their workspace runners. Browser jobs use the headless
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

## Completing the H1 to H7 reviews

Daniel asked on 30 November 2026 for the 388 contracts in H1 to H7 without a `review` object to
be reviewed by many Sonnet 5.5 sessions at once. All 388 now pass, checked against `d2c0c10490`.

- 32 had already passed Opus with the same symbol and states. Their `review` object repeats that
  receipt, including its older source commit and packet hash.
- 356 were reviewed again: 342 by fresh Sonnet sessions, plus 14 that had failed an earlier Opus
  review and were repaired first. 187 passed with their text unchanged and 169 were repaired. A
  repaired text passed only after a Sonnet session that did not write it reviewed it.
- Opus 5.5 spot-checked 36 passing contracts: 28 passed. Four failures clustered in three review
  packets, so the other 41 passes from those packets got a stricter second Sonnet review, which
  failed 24 of them. All failures were repaired and
  reviewed again. Other packets did not get that stricter second pass.

The reviews read the source and ran a few read-only probes. No test suites ran, so the worker's
own test run is still the proof that a recipe works.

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

## Recheck of 97 older H1 to H4 reviews

On 1 December 2026, 97 passing contracts still rested on reviews of older source: 65 had source or
dependency changes and 32 reused an earlier Opus receipt without a new check. All 97 were reviewed
against `f0fc7c0fda` by Sonnet 5.5, with added attention to error classes and messages, defaults,
normalization, dedup branches, real dependencies and exact assertion operands.

- The first review passed 18 and failed 79, mostly for unasserted branches and import or mock paths
  that did not resolve from the test location.
- Sonnet 5.5 repaired the failures. A repaired text passed only after a Sonnet session that did
  not write it reviewed the whole contract. Several contracts needed more than one round.
- Opus 5.5 spot-checked 10 passing contracts: 9 passed. The failed fixture, and one claim that
  another contract never exercised, were repaired and reviewed again.
- All 97 now pass: 79 with repaired text and 18 unchanged.

The reviews read the source and ran read-only probes. No test suites ran.

Known source defects are not asserted as correct behaviour:

- A recurring result with `at: null` leaves the occurrence history `pending`.
  `finishTrackerOccurrence` always sets `at`, so this needs a result supplied another way.
- `XTabReader` does not recheck the page address before it selects a tab or collects posts
  (Tracker item `ckcadm`).
- The follow-up filter treats "Thank you so much for the update." as a request.

The `service.projects-sessions-tracker-native-runtime` unit owns far more source than its contract
covers, which is only the main class. It needs smaller units before that code has contracts.

This recheck also rewrote 20 receipt hashes in other contracts that had hashed non-ASCII text
unescaped. Each old hash matched the current text, and the new one escapes it, as the kit
eligibility check does.

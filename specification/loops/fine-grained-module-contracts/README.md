# Fine-grained module contracts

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
| Total             |       618 |  3,199 |     112 |                                            |

Of the 2,640 active units in the pinned registry, 2,056 already appear in a checked-in scenario.
The module coordinator's earlier contracts account for 152 more, and these waves account for
the remaining 432. The waves also include units already referenced by a broader scenario.

The coordinator receives the 545 root Vitest contracts as input arrays. The
[verification lane index](verification-lanes.json) identifies the other 73 contracts. Hub,
Desktop, Reports and Relay tests use their workspace runners. Browser jobs use the headless
runner on the approved browser host, with the existing viewport and screenshot fixture. Reuse
the owning test state when one already exercises the described behavior. Use synthetic inputs
and fake provider ports in worker fixtures.

Tracker records the review samples, corrections and implementation gaps. The Hub computer
details and provider preference need fixture cases in their existing Home browser suite.
HubDockChat declares the question prop as `tasks` while the component binding and its caller
use `asks`. The recipes record expected outcomes for future module jobs. Those jobs deliver
the resulting tests, screenshots and verification records.

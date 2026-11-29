# Fine-grained module contracts

Tracker item `tzqtn02ecb` records the Harbor and Harness contract breakdown.
The Harbor unit contracts live in [Harbor PR #77](https://github.com/dafuga/harbor-app/pull/77)
and its earlier unit-contract PRs.

These Harness bundles record the expected states for existing units. Each contract names a
registered unit and its main symbol. Each state has a stable ID, a test title, and an assertion
recipe with the input and expected observable behavior. The `skipped` entries identify units that
need another verification lane or already have compile-time coverage.

| Wave              | Contracts | States | Skipped | Author     |
| ----------------- | --------: | -----: | ------: | ---------- |
| [H1](wave-1.json) |        59 |    279 |       1 | Sonnet 5.5 |
| [H2](wave-2.json) |        80 |    510 |       0 | Sonnet 5.5 |
| [H3](wave-3.json) |       122 |    939 |       6 | Sonnet 5.5 |
| [H4](wave-4.json) |       117 |    825 |      18 | Sonnet 5.5 |

The earlier coordinator sampled the contracts against source. The Tracker notes record the
reviewed samples, fixes, and follow-up gaps. Harness's module coordinator uses `.contracts` from
each bundle as input, skips units with an existing scenario, and routes new headless jobs to Codex
Luna medium. The assertion recipes are source expectations. The resulting tests and verification
records are delivered by the module jobs.

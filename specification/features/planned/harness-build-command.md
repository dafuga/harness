---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: `harness build`

Tracker `bwstjg`. Plan only: nothing here is built.

## Overview

`harness build` takes the name of a page, component or feature. The cheapest capable model
plans and designs it, the designs are committed, and the command **stops for Daniel's review**.
After approval it builds with the current pipeline: Sonnet maps, Haiku writes examples and
code, and the shared tester judges. A script decides what runs next. Models only do the step
they are given.

| Requirement (Daniel, 1 and 2 Dec)                                        | Where      |
| ------------------------------------------------------------------------ | ---------- |
| One command taking a page, component or feature name                     | Command    |
| Plan or design first, by the cheapest model that can do it               | Step 1     |
| Page design covers its components: reuse, new shared, page-only          | Step 1     |
| Shared components are modules too                                        | Steps 1, 3 |
| Designs committed; Daniel reviews all designs or the feature explanation | Step 2     |
| Sonnet maps how everything connects                                      | Step 3     |
| Examples by Haiku as much as possible; implementation by Haiku           | Steps 4, 5 |
| Shared tester for everything; no hand-written unit tests                 | Step 5     |
| Features: design model writes an E2E test plan; a cheap model builds it  | Steps 1, 6 |
| Features get a video, by the cheapest capable model                      | Step 7     |
| Design, planning and implementation all run through these commands       | All steps  |

## Command

```sh
harness build <page|component|feature> <name> --goal <text>
harness build status <item> [--json]
harness build continue <item>   # resume; building only starts after approval
harness build cancel <item>     # stop its sessions, keep branch and evidence
```

| Option                 | Meaning                                                          |
| ---------------------- | ---------------------------------------------------------------- |
| `--goal <text>`        | What to make or change. Optional with `--from`.                  |
| `--from <item>`        | Use an existing tracker item and its notes as the request.       |
| `--design-tier <tier>` | `variant`, `page` or `core`; passed to the router as written.    |
| `--video`              | Record a video for a page or component. Features always get one. |
| `--budget-usd <n>`     | Hard cap for all model calls. Default 5, or 12 for a feature.    |
| `--dry-run`            | Print steps, models and estimate. No writes, no model calls.     |
| `--mock`               | Run every step with fake models and a fake tracker.              |

A name already in the registry means a change; a new name means a new thing. An ambiguous name
stops and lists the candidates. A feature is a named set of units, so its name is new or that
of an earlier build. Earlier notes called this `harness change ... --feature`; the 2 Dec
request replaces that. It is separate from `harness generate` (scaffolds, used in step 3) and
`harness task` (the queue, used in step 5).

## Record on the tracker

- One item per build, created by the command or taken from `--from`. It holds kind, name,
  goal, budget and the current step.
- Planning stages: request on `idea`, plan and designs on `design`, implementation on `build`
  (`tracker stage`, `tracker artifact`). Each step adds one note: model, cost, minutes, result.
- `build.json` on the build branch is the receipt: base commit, step states, session IDs,
  approved design commit, costs, evidence paths. `continue` reads it, on any computer.
- The design session is a child item, so tracker launches and routes it like other work.
- Failures, budget stops and the review are recorded on the item, never only in a terminal.

## Step 0: inventory (script, no model)

Resolve the name, check for a matching open item, claim paths and estimate. List the shared
components with their contracts (`harness contracts list`, `search`, `map`) and any approved
designs for the units involved. The design session starts from this list, so reuse does not
depend on a model finding things by searching.

## Step 1: plan and design

Model choice comes only from the zy1xdw router (`designRouteChoice`, PR #774). This command
adds no second router.

| Tier      | Router picks       | Retry       | Command passes this tier when                 |
| --------- | ------------------ | ----------- | --------------------------------------------- |
| `variant` | Sonnet 5.5, medium | Opus, high  | Changing a unit that has an approved design   |
| `page`    | Opus 5.5, high     | Fable, high | `--design-tier page`, or the router matches   |
| `core`    | Fable 5.2, high    | none        | `--design-tier core`, or the router is unsure |

A new component made from existing styles passes `variant`. The router has no Haiku tier and
Haiku design has not been measured; if it is measured and passes, add it inside that router.

| Kind      | What the session produces                                                      |
| --------- | ------------------------------------------------------------------------------ |
| Page      | Page artboards, its component list, and artboards for every new component      |
| Component | Artboards for every state                                                      |
| Feature   | `plan.md` explaining the feature, `test-plan.md` (E2E), and designs for any UI |

Artboards cover desktop, tablet and phone, in `designs/<canvas>/`. Each design also writes
`build.units.json`. Every part of a page is one of:

| Part          | When                                      | Where it lives                      |
| ------------- | ----------------------------------------- | ----------------------------------- |
| Reuse         | An existing shared component fits         | Unchanged, or changed as listed     |
| New shared    | General, likely to be used elsewhere      | Shared component folder, own module |
| New page-only | Specific to this page, unlikely elsewhere | Under that page, own module         |

Each entry has a name, group, props, states, what it reuses and the reason for its choice.
Page-only components are not listed as shared. If a second page later needs one, it moves to
shared and keeps its ID. When the design tier is `page` or `core`, extra states of new
components go to a `variant` child, so the dearer model only sets the direction.

A free script check follows: reused units exist, new names do not collide, every new component
has artboards, every state has all three sizes, and a feature has a test plan.

## Step 2: commit and stop for review

`harness design deliver` (#774) renders, commits the designs in their own PR, links them on the
item and flags it. Daniel sees every design, or the feature explanation with its designs and
test plan, plus the reuse, new-shared and page-only lists and the build estimate.

The command always stops here, for new work and for changes. Requested changes go back to the
design session. Approval records the design commit; editing the design afterwards needs a new
approval. Nothing in steps 3 to 7 runs without it.

## Step 3: map and contracts (Sonnet)

1. Create new units with `harness generate`, using the approved names and groups, reindex and
   commit. The pipeline only accepts registered units in a clean registry. Page-only placement
   needs a new generator option.
2. Sonnet maps how the page, components and modules connect (`scripts/contract-pipeline.ts`),
   Opus reviews the map, and Sonnet writes the contracts. Changes keep the prior contract as
   input; new units are written from the design.
3. A unit outside the approved list is not rewritten. If the map finds one that must change, it
   is added with a reason and sent back to review if it changes what Daniel sees.

Contracts stay on Sonnet because Haiku contracts were measured as dearer and weaker (s99fnf).
One addition is needed: a `--context` input giving each writer the plan and its artboards.

## Step 4: examples (Haiku first)

`rowDataCli.ts` with `HARNESS_ROW_DATA_STAGE=build` (Haiku), then a second run on the
still-unproven rows with `contract` (Sonnet). The 856cfq rig asked row by row from the first
round; confirm the committed script does, or port it.

So far "proven" means proven on existing code. New and changed behaviour has none:

| Row                 | Accepted before the build when                                     |
| ------------------- | ------------------------------------------------------------------ |
| Unchanged behaviour | The tester passes it on existing code                              |
| Changed behaviour   | The tester refuses it on existing code (this is the red record)    |
| New unit            | The tester can express it, and Sonnet agrees it matches the design |

Data is frozen before code is written. After the build every row must pass, and a mutation
check (no model calls) must show each new or changed row fails when the behaviour is broken. If
a new row fails, Sonnet rules whether the code or the row is wrong, and records why. **These
rules for new and changed rows have not been measured.**

## Step 5: build (Haiku, shared tester only)

`stepBuildCli.ts` with Haiku, from the contract, in dependency order: shared components, then
page-only components, then the page. New units are written from nothing, as in c100-1. Changes
use the indexed-edit build (`compactBuild.ts`) so behaviour the contract does not mention is
not rewritten away.

No model or person writes unit tests. The contract and its example rows are the tests, and the
shared tester runs them. Existing tests of changed units and dependents still run until their
rows replace them. Escalation is two Haiku rounds, one Sonnet attempt
(`sonnetBuildFallback.ts`), then stop and flag the failing rows.

**Rows the tester cannot judge block the build.** At the last recorded gap list, pages and
layouts, command-line rows, stores and endpoints had no tester lane. The missing lane is added
to the tester; no one-off test stands in. Page builds therefore wait for the page lane.

Then `harness units check`, audit, typecheck and `bun run check --item <item>`. UI screenshots
come from the contract states (`contract-capture-states.ts`, on the #738 branch). Then a PR.
Merging and deploying keep their existing approvals.

Repository rules in `AGENTS.md` still ask for committed unit, screenshot and red/green tests.
Milestone 4 must make tester rows and captures count for these, and update the rules for units
built this way. Until then those rules apply and a build cannot claim to be finished.

## Step 6: end-to-end tests (features only)

This is the one exception to "tests come from the contract". The `test-plan.md` approved in
step 2 lists each journey, its setup and expected results. Haiku turns it into end-to-end
tests; after one failed retry, Sonnet. Each plan step maps to a named test, checked by script.
The tests must fail before the build and pass after. A failure caused by the product goes back
to step 5. The test may not be weakened to pass.

## Step 7: video (features, or `--video`)

1. A feature reuses its end-to-end tests as the walkthrough. For a page or component, Haiku
   writes a short walkthrough from the approved states, with Sonnet as fallback.
2. `scripts/deliver-feature.ts <item> dev` runs it headless on the built candidate and records
   `feature-delivery.webm`. Recording uses no model.
3. A script checks every state marker was reached. Sonnet low reads the extracted key frames
   and lists each timestamp and what it shows.

Simulated operations show the MOCK badge. `deliver-feature` also finishes the item, so it runs
last. It needs the published Hub address and evidence store credentials on that computer; if
either is missing, the item is blocked.

## Reuse of existing work

| Need                    | Existing piece                                 | Status on 2 Dec                  |
| ----------------------- | ---------------------------------------------- | -------------------------------- |
| Design routing, deliver | `designTaskRoute.ts`, `harness design deliver` | PR #774, open                    |
| Map, examples, build    | `scripts/contract-pipeline*`                   | `cej0t1-haiku-step-build`, no PR |
| Shared tester, captures | `scripts/contract-tester*`                     | PR #738, open                    |
| Queue, quota fallback   | `harness task`                                 | on main                          |
| Video                   | `scripts/deliver-feature.ts`                   | on main                          |
| Scaffolds, inventory    | `harness generate`, `contracts`, `design`      | on main                          |

New work: the command and receipt, inventory and design check, page-only placement, `--context`,
rules for new and changed rows, tester lanes, the E2E converter and the walkthrough step. The
command calls the pipeline's TypeScript stages; it does not wrap `hard-run.sh`.

## Cost and time

Measured, c100-1 (100 existing modules, $26.56, 89.6 minutes):

| Stage                            | Per module | Result                             |
| -------------------------------- | ---------- | ---------------------------------- |
| Map and contracts (Sonnet, Opus) | $0.122     | 100 of 100 published, with retries |
| Examples (Sonnet)                | $0.139     | 474 of 503 rows proven             |
| Build (Haiku)                    | $0.0045    | 469 of 474 decided checks passed   |

After a tester fix (rejudge-1), 77 of 100 modules passed every check and 97 passed every
decided check. Under "tester only", the other 23 would not count as finished.

856cfq (10 modules, 72 rows): Haiku examples $0.13 against Sonnet $0.95; 62 rows proven, all
62 caught their mutation. s99fnf: Haiku contracts cost $2.06 against $1.71 end to end and
published 4 of 10.

**Estimated** with Haiku examples first: 0.122 + 0.013 + 0.019 (Sonnet on about 14% of rows,
at an assumed average price) + 0.0045 = **about $0.16 per module**. Small runs carry relatively
more map overhead. The Sonnet build fallback is not priced.

| Example (estimate)              | Design      | Build and fallback | E2E and video | Total     |
| ------------------------------- | ----------- | ------------------ | ------------- | --------- |
| Change a component, 3 modules   | $1 to $2    | about $1           | none          | $2 to $3  |
| New page, 8 modules             | about $3    | about $2           | none          | about $5  |
| New feature, 15 modules, `core` | $4.50 to $8 | about $3.50        | to $1         | $9 to $13 |

Design figures come from the vvfexn report and assume #774 lands for the lower values. E2E
conversion and video have not been measured. One small build is estimated at 30 to 60 minutes,
not counting the review wait. A feature over its cap stops and asks.

## Mock mode first

A real run costs $2 to $13 and far more than a minute, so mock mode is milestone 0.

- One switch: `--mock` (or `HARNESS_BUILD_MOCK=1`). It refuses a production tracker, Hub or
  evidence store, and a test proves the refusal.
- Fake model, tracker, tester, design and video adapters behind the real interfaces, extending
  the pipeline's offline simulated responses. Logs and any video say MOCK.
- Network-free fixtures: success; invalid design output; review rejected; contract timeout;
  unproven row; row outside the tester; build escalation; E2E failure; budget stop; missing
  video marker; resume after each step.
- A test proves zero paid calls. Tests and evidence runs use mock mode by default.
- One real release check: `--budget-usd 5` on a throwaway component, never merged.
- Whoever changes a model, tracker or tester response shape refreshes its fixtures in that PR.

The command's own code has ordinary tests. "No hand-written unit tests" applies to what the
command builds.

## Build plan

Needs #765 then #738 (tester), #774 (router and deliver), a landed pipeline branch, and the
Harness code hold lifted or this allowed as pipeline tooling.

| #   | Milestone                                          | Done when                                             |
| --- | -------------------------------------------------- | ----------------------------------------------------- |
| 0   | Mock mode and command skeleton                     | A whole build runs offline; zero paid calls proven    |
| 1   | Inventory, tracker record, `status`, `continue`    | Resume works after a kill at every step               |
| 2   | Design through the router, review stop             | Page design classifies its parts; no build unapproved |
| 3   | Scaffold, page-only placement, `--context`, map    | Contracts for one new and one changed unit            |
| 4   | Haiku examples, new-row rules, tester gates, rules | 10-unit measurement with new and changed units        |
| 5   | Tester lanes for pages, stores, endpoints, CLI     | A page builds with no hand-written test               |
| 6   | Feature E2E converter and video                    | One real feature walkthrough with checked frames      |
| 7   | Real release check                                 | One real component change within budget               |

Add `harness info build` and the Harness skill entry with milestone 1. The main risks are
milestone 4 (examples for code that does not exist) and the size of milestone 5.

## Not in scope

Automatic merge or deploy, apps other than Harness, a second model router, and Haiku contracts.

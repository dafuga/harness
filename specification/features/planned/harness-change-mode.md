---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: change mode for `design`, `plan` and `build`

Tracker `y7zkd4`. Audit and spec only. Nothing here is built. Review by Chief of Staff and
Daniel comes before any code.

## Request (Daniel, 3 Dec)

Updating an existing page works the same way as making one. The old design is the reference,
and a new design is drawn from it with the requested change. `plan` decides per part whether
to keep, adapt, add or replace components. `build` edits the existing code.

**Decision (Daniel, 3 Dec):** a shared component changes only in a backward-compatible way.
Every existing user keeps passing its checks. When a change cannot be compatible, the plan
creates a new variant instead. Plan and build both enforce this, and build proves it by running
every existing user's checks.

## Audit: what exists today

Refs: `M` = `origin/main` (eb3b1c00b). `D` = `feat/ex5yh1-design-style-reference`. `P` =
`fix/bwstjg-design-crop-selection`. `B` = `feat/sbk6ze-build-parallel-waves`. Paths are under
`src/commands/development-tooling/build-command/` unless they start with `src/`.

### Design

| Capability                      | Today                                                                                                            | Where                                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `design page` flags             | `--goal --from --json --budget-usd` (M). D adds `--reference --style --content --model`                          | `BuildCommand.ts:81-84` M, `:76-94` D                                                                |
| Old screen as **look**          | `--style` (PNGs or saved pages; colours, type and chrome only)                                                   | `designStyleInputs.ts:40-56` D                                                                       |
| Old screen as **content**       | `--content`, read into a text inventory. The drawing model never sees the picture                                | `designStyleInputs.ts:59-83` D                                                                       |
| Free-text change request        | Partial. `--goal` reaches only the inventory prompt, never the drawing prompt, and is refused with `--reference` | `designContentInventory.ts:41` D                                                                     |
| Approved design exists          | Opposite of revising: without draw flags it is returned unchanged                                                | `designPlanModes.ts:34-38` D                                                                         |
| Rerun as a revision             | No. Artboards are overwritten in place, and the old version survives only in Git                                 | `designFromReferences.ts:136-148` D                                                                  |
| Approval history                | No. Re-approval rewrites `designs/pages/<Name>.json`                                                             | `pageDesignManifest.ts:76-82` D                                                                      |
| Load the old approved artboards | Yes, as helpers: `readPageDesign`, `savedArtboards`, `stylePictures`                                             | `pageDesignManifest.ts:88-108`, `designStyleInputs.ts:95-119` D                                      |
| Old\|new picture                | No. `design render` writes one PNG per artboard                                                                  | `src/.../renderDesign.ts:8-23`                                                                       |
| "Unchanged elsewhere" check     | Pieces only: `referenceFailure` (fill likeness ≥ 0.85, region gaps), `missingTexts`, `styleScore` ≥ 0.7          | `designReferenceRender.ts:81-96`, `designContentInventory.ts:100-111`, `designStyleScore.ts:20-94` D |

### Plan

| Capability               | Today                                                                                                                | Where                                                        |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Inputs                   | Only `designs/pages/<Name>.json` and its pictures. No registry, contracts or source                                  | `generateDesignPlan.ts:47-87` P                              |
| Extra input refused      | "Planning accepts only the target name as input"                                                                     | `designPlanModes.ts:9-20` P                                  |
| Detects an existing page | Not in plan. `buildInventory` does it, but only build calls it                                                       | `buildInventory.ts:49-88` M                                  |
| Per-part decision        | Shared parts only: `reuse\|adapt\|new`, measured against library **pictures**. Sections get none. No keep or replace | `designPlanProposal.ts:19-27`, `settleSharedParts.ts:5-11` P |
| Part to unit link        | None. Plan rows carry no unit id or source path                                                                      | `generateDesignPlan.ts:156-184` P                            |
| Change-aware planner     | `planBuild.ts` (existing/new status, callers, reuse vs build checks), **not wired**, and **deleted on P**            | `planBuild.ts:34-216` M                                      |
| Shared-change rule       | None. "Adapt" is a label                                                                                             | grep P                                                       |
| Old vs new design diff   | None. Only throws "Approved design revision changed"                                                                 | `designPlanModes.ts:21-33` P                                 |

### Build

| Capability                  | Today                                                                                                                                                                                 | Where                                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `change` vs `create`        | Chosen when an active unit matches the name or a feature spec exists                                                                                                                  | `buildInventory.ts:60-74` M/B                                                                     |
| `change` alters behaviour   | No. Recorded in `build.json` only                                                                                                                                                     | `liveReceipt.ts:72`, `liveBuild.ts:46` B                                                          |
| Edit existing page code     | No. The brief says "from this contract and the design crop only: do not open, copy or adapt other implementation files", which contradicts the generic "inspect current files" prompt | `buildTaskBrief.ts:47,55` B, `src/services/agents-providers/module-task-service/taskPrompt.ts:39` |
| `reused`                    | True when `shared-primitives/<Pascal>.svelte` exists. Gets no task, so `adapt` is never acted on                                                                                      | `buildTaskOrder.ts:76-94`, `buildTaskStages.ts:67` B                                              |
| Data rows build/adapt/reuse | Display only. No caller on B                                                                                                                                                          | `buildDataModules.ts:46-49` M                                                                     |
| Existing tests run          | No. `verificationFiles` is only the new part test                                                                                                                                     | `buildTaskInput.ts:94-98` B                                                                       |
| Page test                   | Always writes `test/routes/<kebab>.test.ts`, overwriting any existing test with that name                                                                                             | `buildTaskOrder.ts:79` B                                                                          |
| Users of a shared component | A dependents map exists for `contracts map` but is unused by build                                                                                                                    | `src/.../contracts-command/mapContracts.ts:25`                                                    |
| Worker                      | Haiku 5.5, medium effort, one retry                                                                                                                                                   | `liveTaskBuild.ts:25-28` B                                                                        |
| Landing                     | Only `[target, test]`                                                                                                                                                                 | `buildTaskStages.ts:126-137` B                                                                    |

**Summary:** build detects a change but rewrites the target from scratch. Plan cannot see
existing code at all. Design cannot take a change request.

## Flow

```sh
harness design page HubListsPage --change "Add a 'Due this week' filter chip above the lists"
harness design attach lists --item <id> --stage design     # review shows old | new
harness plan page HubListsPage                             # detects a change
harness build page HubListsPage                            # edits existing code
```

### 1. `design page <Name> --change "<text>"`

- **Requires** `designs/pages/<Name>.json`. Without it the command refuses with: "No approved
  design for <Name>. Approve a baseline first." (See "Pages without an approved design".)
- **Base:** the approved artboards at their pinned `revision` (`readPageDesign`), every
  platform, plus the manifest's `library` sheets.
- **Drawing:** one call per artboard. The model gets the old artboard HTML, its picture and the
  change text. It is told: change only what the text asks for and keep every other element,
  text and token. The model climb (Haiku → Sonnet → Opus) comes from `designFromStyle.ts`.
- **Output:** the same artboard paths, rewritten. The old version stays reachable through the
  pinned revision. The run folder also holds `diff-<artboard>.png` for each artboard: old | new
  | changed regions outlined. That picture is attached to the review item next to the canvas.
- **Checks (script, no model).** A failure climbs one model tier:
  1. Every old text is still present, except texts the change names for removal
     (`missingTexts` against the old artboard).
  2. Outside the changed regions, fill likeness is at least 0.85 (`referenceFailure`, with
     changed regions masked).
  3. Style score against the old artboard is at least 0.7.
  4. At least one region changed. An identical redraw fails.
- **On approval** the manifest keeps its lineage. It gains
  `previous: [{revision, approvalItem, change}]` (newest first) and `change: "<text>"`.

### 2. `plan page <Name>` in change mode

**Detection.** The plan is a change plan when the manifest has `previous` or `buildInventory`
returns `operation: 'change'`. Otherwise it is planned from scratch, as today.

**New inputs, read only:**

- The target unit, its child units (registry dependencies), their contracts and source paths.
  This reuses `buildInventory` and the callers logic from M's `planBuild.ts`, which moves into
  the plan rather than being dropped.
- The changed regions from the design diff, mapped to sections and crops.

**Decision for every part,** sections included:

| Decision  | When                                                                                   | Build gets                                                                                                      |
| --------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `keep`    | The unit exists and its crop has no changed region                                     | No task. Its existing tests still run                                                                           |
| `adapt`   | The unit exists and its crop changed                                                   | An edit task on the existing file                                                                               |
| `new`     | No existing unit fits                                                                  | A new unit, page-only or shared as today                                                                        |
| `replace` | The existing unit cannot express the new crop, or the part is gone from the new design | A new unit (or none), and the page stops using the old one. The old one is not deleted while other users remain |

Each row carries the unit id, source path, contract path and a one-line reason.

**Shared component rule (Daniel's decision).** For an `adapt` on a shared unit, the plan must:

1. List every existing user, taken from registry Used In / `mapContracts` dependents, with
   their test files.
2. State the compatible form of the change. Only additive changes count:
   - a new optional prop whose default reproduces today's behaviour;
   - a new optional snippet or slot;
   - a new value of an existing variant prop.
     Renamed or removed props, changed defaults and changed output for existing props are not
     compatible.
3. When no compatible form exists, plan a **variant** instead: a `new` shared unit (for
   example `PillCount`), or a `variant` child as in `harness-build-command.md`. Existing users
   stay on the original, untouched.

**Plan check (script, no model).** It fails when:

- a shared `adapt` row lacks its user list or its compatibility statement;
- the new contract removes or renames a prop, output or error, or changes a default, compared
  with the old contract (`harness contracts diff` field comparison);
- a `keep` row sits on a changed region.

### 3. `build page <Name>` in change mode

`operation: 'change'` finally changes behaviour.

- **Edit tasks** for `adapt` rows. The brief gives the existing source as the starting point,
  the contract, and the old and new crops. It says: "Edit this file in place. Keep everything
  the new design does not change." Haiku by default.
- **Shared parts** are located by registry unit, not by the computed `shared-primitives` path.
  This stops duplicate components from being built.
- **Verification files** for each task are:
  1. the new rows;
  2. the target's existing tests;
  3. for an adapted shared unit, every listed user's tests and tester rows.
     All of them must pass.
- **Existing tests are read-only** for the worker. New assertions go into a new file
  (`test/routes/<kebab>.change.test.ts`) and never overwrite an existing test. A diff touching
  an existing test file fails the task.
- **A user's test failing** after a shared edit fails the task with cause `compat`. There is no
  retry that edits the user. The build stops and points back to the plan for a variant.
- **Landing** allows every file listed by the plan's `adapt`, `new` and `replace` rows, not
  only `[target, test]`.
- **Receipt** (`build.json`). Each part records:
  - `action: keep|edit|new|replace`;
  - its base blob;
  - which existing, user and new tests ran, with their results.

## Pages without an approved design

Most built pages, for example `packages/hub/src/routes/projects/+page.svelte`, have no
`designs/pages/<Name>.json`. A baseline step would capture the running page at desktop, tablet
and phone, then draw matching artboards with `--reference`. Daniel approves those unchanged
before the first `--change`. **This step is out of scope for the first milestone and needs
Daniel's go-ahead.**

## Proof scenario

**Page.** `HubListsPage` has an approved design (`designs/pages/HubListsPage.json`, canvas
`designs/lists/`). `HubRemindersPage` does not exist on any branch; Reminders appears only as a
nav link inside the Lists artboards. **The Lists code from bwstjg must be landed first.** Until
then the proof runs in a clone holding that build.

1. **Design.** `--change "Add a 'Due this week' filter chip above the lists"`. Expected:
   - the diff picture outlines only the chip row on desktop, tablet and phone;
   - all four checks pass.
2. **Plan.** Expected:
   - the page and its toolbar section are `adapt`;
   - list cards are `keep`;
   - the chip is `keep` on the shared `Pill` if it fits. If it needs a count badge, `Pill` is
     `adapt` with an optional `count` prop, and the row lists every `Pill` user.
3. **Build.** Expected:
   - edits `HubListsPage`;
   - the existing Lists tests pass unchanged, the new chip rows pass, and every `Pill` user's
     tests pass;
   - the receipt shows `edit`, `keep` and the test lists.
4. **Negative case,** in a fixture: a change that renames a `Pill` prop. Expected:
   - the plan check refuses it;
   - forced through, the build fails with `compat`;
   - planning again produces a variant.

**Cost.** Estimated from measured runs: design USD 0.05 to 0.4, plan about USD 1, build USD 2
to 3 ("change a component, 3 modules"). It exceeds a minute, so mock mode comes first, using
`HARNESS_BUILD_MOCK_RUNNER=1` for plan and build plus a recorded model fixture for design.
After that there is one real run under a USD 5 cap.

## Milestones and coverage

Each milestone extends the standard tests and adds no one-off test.

| #   | Work                                                                                   | Extends                                                                |
| --- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 1   | `--change`, old\|new diff picture, the four checks, manifest `previous`                | `test/design-references.test.ts`, the design command tests on D        |
| 2   | Change plan: inputs, keep/adapt/new/replace, shared compatibility rule, plan check     | `test/build-command.test.ts`, `test/support/build-plan-crop-checks.ts` |
| 3   | Edit tasks, existing and user tests, read-only tests, `compat` cause, landing, receipt | `test/commands/build-command`, the part-tester checks on B             |
| 4   | The proof scenario above, mock first, then one real run                                | Feature delivery evidence                                              |

## Order and ownership

- Design files are being changed by `ex5yh1`, plan files by `bwstjg` and build files by
  `sbk6ze`. Milestone 1 starts after D lands, 2 after P, and 3 after B.
- `planBuild.ts` is deleted on P. Its existing/new and callers logic must be moved into the
  plan in milestone 2, not lost.

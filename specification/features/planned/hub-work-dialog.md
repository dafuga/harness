---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Hub Work dialog: plan

Tracker item: 1aft18 (HubWorkDialog: plan).
Approved design: approval item b433r5mg90, revision 39c75ff1f9db27d0bbcc43a8a6cb7d44cad12c59, manifest `designs/pages/HubWorkDialog.json` (decision `approved`).
Artboards (in git history at commit e7a33dfe1c9): `designs/hub-work-dialog/Desktop.html` ("Work in progress: desktop") and `designs/hub-work-dialog/Phone.html` ("Work in progress: phone"); canvas `designs/hub-work-dialog/canvas.json`.
Built so far: `HubWorkDialogTaskList.svelte` was landed in commit 0f67266c2ad on remote branch `build/eqgpe2-r209`. It is not on `main` yet.

## Destination

The Work list is where a signed-in person sees the tasks in progress across their projects, and the work waiting on them. It is a list with filters and sorting, not a form. Nothing on it edits data inline, so no form sits inside a card (see the design-patterns skill).

## Layout (from the approved artboards)

- Header: title `Work in progress`, with a count line `12 tasks across 6 projects`.
- Sort control with two options: `Soonest first` and `By project`.
- Filter control `Show done` (a toggle for done rows; its default state is not shown in the artboards).
- Rows, one per task, each with:
  - Title (for example `Approve the Nudge production window`).
  - Meta line `project · owner · state` (for example `Nudge · Chief of Staff · Needs you`).
  - Due text on the right (for example `overdue 20m`, `in 25m`, `in 6h`, `tomorrow 07:00`, `Mon`).
- Desktop: the list sits beside the Hub sidebar, which is the same destination list used across Hub pages.
- Phone: the same rows stacked in one column, with the sort and filter controls above the list.

## Data and states

- States shown in the design: `Needs you`, `In progress`, `Blocked`. `Done` is a state the `Show done` toggle reveals (the artboards do not show a done row).
- The count line is live: it counts open tasks and distinct projects, and it must follow the same filter as the list.
- Proposed (not shown in the artboards; confirm with Daniel before building): due text is relative to now, and `overdue` rows keep their red state.
- Proposed: `Soonest first` orders by due time with overdue rows first; `By project` groups rows under each project name.
- Singular and plural follow the count (`1 task across 1 project`).
- Each row is one tappable target; the whole row opens the task.

## Work breakdown (one session per ticket)

1. Shared list primitives: `WorkItemRow`, `WorkItemList`, `SortOptionButton` (listed as PLANNED in the component registry on `build/eqgpe2-r199`). Where to look: `packages/hub/src/components/shared-primitives/` on the build branch; confirm the registry before coding.
2. Dialog task list: wire `HubWorkDialogTaskList.svelte` (on `build/eqgpe2-r209`) to the primitives and the live task source. Tests: unit tests for the count line and the sort order, and a browser test at desktop width and 320 px.
3. Filters and grouping: `Show done` toggle and `By project` grouping, with the due-text rules above. Tests: unit tests for the due-text function (overdue, minutes, hours, day names, absolute time).
4. Visual proof: screenshots of desktop and phone compared against the two approved artboards, following the ui-polish-check checklist (spacing, state labels, number formatting).

## Acceptance

- Every row and control in the approved artboards exists in the built page, in the same order, on desktop and phone.
- The count line matches the rows shown for the current filter.
- Each row opens its task; no row is a dead link.
- Phone layout has no horizontal scroll at 320 px and keeps a 16 px side gutter.
- Screenshots of desktop and phone are attached to the done note.

## Open questions (to confirm before building)

- The landed component on `build/eqgpe2-r209` must be reconciled with this plan before it reaches `main`. Confirm which branch the build pipeline will use.
- The live check of counts against a real signed-in account is not part of this plan's done proof.

## Out of scope

- The Hub home dashboard and its tiles (they link to this list; they have their own items).
- The task detail views that a row opens.
- Changing the approved design.

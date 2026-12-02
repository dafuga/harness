---
status: planned
shippedIn: null
unitIds: []
owner: p8ad25hax8
reviewedAt: null
approvalItem: rkvbena0rh
designRevision: 509ba4b81c548300bbe6e6f18ada0dc5884e3c2d
designCanvas: lists
buildTarget: HubListDetailPage
buildKind: page
sourceRevision: fdd1a10f7a9a24fbb43ba8b2e2e7aac09e134a03
buildTargetUnit: reports.component.projects-sessions-hub-home-hub-list-detail-page
buildUnits:
  - reports.component.projects-sessions-hub-home-hub-list-detail-sidebar
  - reports.component.projects-sessions-hub-home-hub-list-item-row
  - reports.module.projects-sessions-hub-home-hub-lists
reuseUnits:
  - reports.component.projects-sessions-hub-home-hub-lists-section
  - reports.component.projects-sessions-hub-home-hub-lists-page
  - reports.component.projects-sessions-hub-home-hub-list-card
---

# Build request for the Hub single-list view

Build the open list named **Groceries** through `harness build page HubListDetailPage`. Scope is the open detail page. Reuse the existing navigation from the Lists section, overview and card. Use the approved artboards for the detail screen and its row states. Start with contract mapping. Record the approval item and exact source revision in the build receipt, with design generation marked skipped. The approval covers these source bytes. The benchmark measures this run separately from a new page that needs a design.

## Design and existing work

Daniel approved the designs on 1 December in Tracker item `rkvben` and assigned this single-list build in `p8ad25hax8`. The approved [Lists specification](https://github.com/dafuga/harness/blob/509ba4b81c548300bbe6e6f18ada0dc5884e3c2d/specification/features/planned/hub-lists.md) describes adding, ticking, editing, reordering, deleting, tracking and agent-kept rows. Resolve the following files under `designs/lists/` at that commit.

| File                | Role in the open-list flow                                            | Git blob                                 |
| ------------------- | --------------------------------------------------------------------- | ---------------------------------------- |
| ListDesktop.html    | Groceries, progress, add field, Done, tracking and agent access       | bd3207a05cf340e38f492c41c2ba92e57d92cf08 |
| ListPhone.html      | Back navigation, tracking summary, bottom composer and five-tab shell | c85dd121248020ffd5118d049821e6fbcac5f19f |
| ListCardStates.html | Whole-card entry, keyboard focus, counts, new items and empty list    | 453e22753b6e0c28322d86b24dc9384f9ff2f78c |
| AgentRowStates.html | New and updated rows, held values, removal and undo                   | 5996fb7db5137943bec6a83e1ecda1b03f61d403 |

[Draft PR #703](https://github.com/dafuga/harness/pull/703) already contains the v1 list store, entry card, detail component and browser flow. Reference snapshot `fdd1a10f7a9a24fbb43ba8b2e2e7aac09e134a03`. Those units are absent from benchmark main `a9ffdafaba672fd75ee9776a1e99e1e427a36a49`. Resolve the owning units at the actual build base before generating code. Preserve their identities and original authorship. Coordinate integration with `683q5a` when the candidate still depends on that branch.

## Component ownership

Keep Progress, Tracking and Agents that can add under the list detail page. They own the list-specific values, permissions and callbacks. The sidebar composes them. Use shared components for the settings list, settings row, agent chip, add-agent button, toggle and progress bar. On the left, share the existing item row across To do and Done, the add-item input and the section heading. Reuse Card and DetailList for the frame and label/value layout. The companion plan records the proposed callers, images and contracts for review.

## Contract input

| Owner in #703                       | Input and expected result                                                                                                                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HubListsSection` and `HubListCard` | Existing navigation opens one authorized list by ID and restores context on return. Reuse this behavior unchanged.                                                                                                                                   |
| `HubListDetailPage`                 | Consume the selected list, item order, completion, tracking, access state and mutation callbacks. Render its heading, counts, To do and Done sections. Reflect successful changes after reopening.                                                |
| `HubListItemRow`                    | Preserve item identity, authored text, attribution, order and timestamps. Enter saves, Escape cancels, Alt+Arrow reorders. Show the optimistic tick, its undo affordance and the subsequent move into Done.                                       |
| `HubListDetailSidebar`              | Show progress, tracking, date/reminder and allowed agents on desktop. Make tracking reachable from the compact phone view.                                                                                                                        |
| Agent-kept row presentation         | Show actor and time, changed fields and New, Updated, Your edit or Differs as applicable. Preserve the owner's effective value and count it. Present a held large removal before applying it. Reuse the approved row sheet for concrete examples. |
| Store and actions                   | Respect owner versus agent permissions. Offline or read-only access disables writes. Rejected mutations keep the last confirmed data visible. Route persistence and undo through the existing Lists actions.                                      |

Use synthetic Groceries data with 12 items, 5 done and 7 to do, including Oat milk and Candles for Saturday added by Family at 18:36. Show the latest two completed items and expand the remaining three. Add two newline-separated items, tick one, undo, edit, cancel an edit, reorder, delete and undo within six seconds. Verify counts, persisted order, focus and attributions. Include an empty list, an all-done list, a long linked item, a read-only list and the agent-row examples. Keep 44 px phone controls and wrap long text.

## Verification input

Use the command's contract, check-data, implementation and shared tester stages. Record each unit and row verdict, writer, retries and any unsupported tester lane. Exercise the existing `w9f30x-hub-list-detail-page`, `w9f30x-hub-list-item-row` and `w9f30x-hub-list-card` scenarios and the Hub flow at `packages/hub/tests/e2e/hub-lists.spec.ts` through the candidate.

Run browser work on MB2. Capture desktop (1440 px), the registered tablet viewport and phone (390 px), including light and dark. Reach each state through the running app. Inspect the desktop sidebar, phone bottom field and tab bar, completed rows, focus, agent states and any opened dialogs. Attach original images to the tested revision with state, viewport, timing and memory. Keep the source, build receipt, shared tester evidence and screenshot references together.

Use the Lists application's mock store for deterministic browser data. The real-model build receipt still records actual provider use. In simulated app flows show MOCK and verify zero outbound agent, chain, and notification calls. Exercise real app storage only on the approved development path.

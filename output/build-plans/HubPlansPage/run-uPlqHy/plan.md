Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubPlansPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubPlansPage | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubPlansPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Plans Page | The complete approved page. | — | [View](./artboard-0.png) |
| Status filter bar | Top row of six status filter buttons (All, Draft, In review, Approved, In progress, Done), each showing a count badge. Appears as ordinary top-of-page content. | HubPlansPage | [View](./main-0.png) |
| Plan list | Single-column list of five plan cards, one per plan: Hub home redesign (In review), Tracker hub failover (In progress), Signed desktop releases (Approved), Nudge billing v2 (Draft), and iOS pairing polish (Done). Each card shows the plan title, a status badge, an update line, a progress bar with a done/total fraction, three checklist items marked done or not done, and Open plan and Discuss action buttons. | HubPlansPage | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| New plan button | Top-bar button labeled 'New plan' with a 16px icon, sized 120x32 in the page's top bar. | HubPlansPage | new | — | [View](./shared-0.png) |
| Close icon button | Icon-only button with accessible label 'Close', sized 32x32, showing a 16px icon in the top bar. | HubPlansPage | new | — | [View](./shared-1.png) |
| Status filter chip | Button showing a status name ('All', 'Draft', 'In review', 'Approved', 'In progress', 'Done') followed by a count in a separate span. Six appear in the filter row. | Status filter bar | new | — | [View](./shared-2.png) |
| Card frame | Bordered article container holding a plan's content. Used as the outer box for each plan card. | Plan card | new | — | [View](./shared-3.png) |
| Plan card | Card frame showing a plan's title, a status badge, an update line, a progress bar with an 'x/y' count, a milestone checklist, and two action buttons. Five instances appear in the list. | Plan list | new | — | [View](./shared-4.png) |
| Status badge | Small text label showing a plan's status ('In review', 'Approved', 'Draft', 'In progress', 'Done'), placed beside the plan title. | Plan card | new | — | [View](./shared-5.png) |
| Progress bar | Track (a thin 8px bar with a progressbar role) with an inner fill span. The 'x/y' count beside it is separate text and not part of this component. | Plan card | new | — | [View](./shared-6.png) |
| Milestone checklist | Group of milestone entries listed under the progress bar in each plan card. | Plan card | new | — | [View](./shared-7.png) |
| Milestone item | Repeated row inside the milestone checklist: milestone text with a status phrase (e.g. 'Done' or 'Not done') and a trailing 16px icon. | Milestone checklist | new | — | [View](./shared-8.png) |
| Open plan button | Button labeled 'Open plan' with a 16px icon, sized 128x32, in each plan card. | Plan card | new | — | [View](./shared-9.png) |
| Discuss button | Button labeled 'Discuss' with a 16px icon, sized 128x32, in each plan card. | Plan card | new | — | [View](./shared-10.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Plans list store / API | Fetches the project's committed plans and their checklist items as the source for the plans list. | HubPlansPage plan list | packages/hub/src/routes/api/[...path]/hub-projection-service/hubCatalog.ts | changes |
| Plan record reader | Validates committed plans and turns their current designs into the planning records each card displays. | Plans list store / API | packages/hub/src/utils/networking-security/hub-catalog/hubPlanRecord.ts | exists |
| Plan status filter controller | Holds the selected status filter and derives the visible plan list plus per-status counts. | HubPlansPage status filter chips, HubPlansPage plan list | NEW | new |
| Plan progress and card text helper | Pure helpers that compute done/total checklist progress, the fraction label, and relative update wording for each plan card. | HubPlansPage plan list | NEW | new |
| Create plan action | Submits a new plan for the project and refreshes the plans list after it is created. | HubPlansPage New plan button | NEW | new |
| Plan card navigation action | Routes the Open plan and Discuss actions on a plan card to their target views. | HubPlansPage plan cards | NEW | new |

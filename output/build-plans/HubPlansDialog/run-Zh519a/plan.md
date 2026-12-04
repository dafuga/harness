Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubPlansDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubPlansDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubPlansDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Plans Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Plan status filter | A grouped row labelled "Plan status" with six toggle buttons: All (count 5), Draft (1), In review (1), Approved (1), In progress (1), and Done (1). Each button shows its status label and a count badge, and the row sits above the plan list. | HubPlansDialog | [View](./main-0.png) |
| Plan card list | A vertical list of five plan articles, each with a title, status badge, "Harness · updated …" meta line, a progress bar with a "done of total" fraction, a checklist of up to three steps with icons, and an Open plan and a Discuss button. The cards are, in order: Hub home redesign (In review, 2/5), Tracker hub failover (In progress, 5/7), Signed desktop releases (Approved, 4/9), Nudge billing v2 (Draft, 0/6), and iOS pairing polish (Done, 6/6). | HubPlansDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | h2 heading reading Plans at the top of the dialog (64x32). | HubPlansDialog | new | — | [View](./shared-0.png) |
| New plan button | Text button labeled New plan in the dialog header (96x32). | HubPlansDialog | new | — | [View](./shared-1.png) |
| Close icon button | Icon-only button in the dialog header with an accessible label of Close, containing a 16x16 svg (32x32). | HubPlansDialog | new | — | [View](./shared-2.png) |
| Status filter chip | Button in the plan status group showing a status label (All, Draft, In review, Approved, In progress, Done) followed by a count span. | Plan status filter | new | — | [View](./shared-3.png) |
| Card frame | Article container (392x232) that groups one plan's header, meta line, progress, step list and actions into a single box. | Plan card | new | — | [View](./shared-4.png) |
| Plan card | Specific plan card built on the card frame: a title heading, status badge, meta line, progress bar with its count, a step list, and Open plan and Discuss buttons. | Plan card list | new | — | [View](./shared-5.png) |
| Status badge | Small span showing a plan's status word (In review, In progress, Approved, Draft or Done) in the top row of a plan card. | Plan card | new | — | [View](./shared-6.png) |
| Progress bar | Track element with role progressbar (312x8) and an inner fill element of the same size; the step count caption beside it is separate text. | Plan card | new | — | [View](./shared-7.png) |
| Plan step list | Unordered list of step items shown under a plan card's progress bar. | Plan card | new | — | [View](./shared-8.png) |
| Plan step row | Repeated list item showing one step's name (for example Agree the five sections) with a small 8x8 svg icon. | Plan step list | new | — | [View](./shared-9.png) |
| Open plan button | Button labeled Open plan at the bottom of each plan card (176x32). | Plan card | new | — | [View](./shared-10.png) |
| Discuss button | Button labeled Discuss beside Open plan at the bottom of each plan card (176x32). | Plan card | new | — | [View](./shared-11.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Plans snapshot store | Shares one reactive Hub Home snapshot and live updates with the plans dialog so the plan list and status counts stay current. | Plans dialog content, Plan status filter, Plan card list | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Plans reading lifecycle | Starts and refreshes the signed-in Hub Home reading while the plans dialog is open, keeps the last complete snapshot, and stops reads when it closes. | Plans dialog content, Dialog open/close controller | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Plans API client | Reads the authenticated Hub Home projection that holds the account's plans and exposes it only when the account has access. | Plans snapshot store, Plans reading lifecycle | packages/hub/src/components/projects-sessions/hubHomeClient.ts | exists |
| Open plan action | Opens a plan's current document or pinned canvas from its card's Open plan button. | Plan card list | packages/hub/src/components/projects-sessions/hubHomeReads.ts | exists |
| Discuss plan action | Starts a discussion about a plan from its card's Discuss button through the Hub Home chat endpoint. | Plan card list | packages/hub/src/routes/api/hub-home/chat/+server.ts | exists |
| Plan status filter and counts helper | Pure helper that counts plans per status, including the All total, and filters the plan list by the selected status. | Plan status filter, Plan card list | NEW | new |
| Plan card formatting helper | Pure helper that turns a plan's steps into done-of-total progress, the progress bar fraction, and the relative updated-time text. | Plan card list | NEW | new |
| Create plan action | Mutation that creates a new plan from the New plan button and refreshes the plan snapshot on success. | Plans dialog content | NEW | new |
| Dialog open/close and filter state controller | Holds the plans dialog open state, the selected status filter, and the close and New plan handlers. | Plans dialog content, Plan status filter | NEW | new |

Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | ProjectOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Project Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Page title and summary | Top-bar content with the PROJECTS eyebrow label, the headline '1 project is waiting on you', and the summary line '5 projects · 1 live session' (e47–e50). | ProjectOverviewPage | [View](./main-0.png) |
| Computer status | Top-bar content with a computer icon, the linked computer name 'fixture-computer', and a 'busy' status badge (e51–e56). | ProjectOverviewPage | [View](./main-1.png) |
| State filter | Group of six selectable filter buttons (All, Needs you, Blocked, Active, Quiet, Done), each with a count badge. All is the selected filter with a count of 5 (e58–e76). | ProjectOverviewPage | [View](./main-2.png) |
| Needs attention | Section headed NEEDS ATTENTION with a count of 2, containing two project cards: fixture-needs (Needs you state, question item fx-1) and fixture-blocked (Blocked state, blocked item fx-2). Each card has an Open item button (e77–e107). | ProjectOverviewPage | [View](./main-3.png) |
| Active | Section headed ACTIVE with a count of 1, containing one project card for fixture-active. The card shows Active state, 1 live session, an in-progress item with no ETA, and the last milestone (e109–e128). | ProjectOverviewPage | [View](./main-4.png) |
| Quiet | Section headed QUIET with a count of 1, containing one project card for fixture-quiet. The card shows Quiet state, no live session, and 1 item in progress (e129–e138). | ProjectOverviewPage | [View](./main-5.png) |
| Done | Section headed DONE with a count of 1, containing one project card for fixture-done. The card shows Done state, no live session, and 2 done items (e139–e148). | ProjectOverviewPage | [View](./main-6.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Uppercase heading text (NEEDS ATTENTION, ACTIVE, QUIET, DONE) that titles a group of project cards. The count beside it is separate text and is not part of this component. | Needs attention, Active, Quiet, Done | new | — | [View](./shared-0.png) |
| Card frame | Box that wraps one project's content, rendered as an article element. Every project card is built on this frame. | Project card | new | — | [View](./shared-1.png) |
| Project card | Card built on the card frame. It shows a project name heading, a project state status badge, a live session line (No live session or 1 live session), and one or more item or milestone text blocks. Needs-attention cards also show an Open item button. | Needs attention, Active, Quiet, Done | new | — | [View](./shared-2.png) |
| Project card list | Group that holds the repeated project cards in the Needs attention section, currently two cards (fixture-needs and fixture-blocked). | Needs attention | new | — | [View](./shared-3.png) |
| Status badge | Small pill-style label with short uppercase or title-case text. It appears as the busy computer status, project states (Needs you, Blocked, Active, Quiet, Done), item states (NEEDS YOU, BLOCKED), and the No ETA estimate value. | Computer status, Needs attention, Active, Quiet, Done | new | — | [View](./shared-4.png) |
| Filter button | Button in the state filter group. It shows a text label (All, Needs you, Blocked, Active, Quiet, Done) followed by a separate count value. One button is marked as the selected filter. | State filter | new | — | [View](./shared-5.png) |
| Open item button | Text button labeled Open item that opens the item in a detail view. It appears inside needs-attention project cards. | Needs attention | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Tracker overview snapshot API | Serves the stored Project Overview snapshot that the page reads for every project, its state, items, live session and milestone. | Project overview page data load | packages/hub/src/routes/api/tracker-overview/+server.ts | exists |
| Project overview page client | Loads the overview snapshot for the page, holds loading and error state, and exposes the project list to the page sections. | Project overview page data load, Needs attention section, Active section, Quiet section, Done section | packages/hub/src/routes/tracker-overview/overviewClient.ts | changes |
| Project grouping and summary helper | Pure helper that sorts projects into the Needs attention, Active, Quiet and Done groups, computes per-group and per-filter counts, and derives the header summary line and waiting-on-you headline. | Page header summary, Filter count badges, Needs attention section, Active section, Quiet section, Done section | NEW | new |
| Project state filter | Holds the currently selected state filter (All, Needs you, Blocked, Active, Quiet, Done) and applies it to the grouped projects so only matching sections show. | Filter button group | NEW | new |
| Open item action | Navigates from a project item card to that item's detail view when the owner activates Open item. | Needs attention section item cards | NEW | new |
| Linked computer status source | Reads the signed-in account's linked computer name and its current busy status shown in the page header. | Page header computer status | packages/hub/src/components/projects-sessions/hubHomeReads.ts | exists |

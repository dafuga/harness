Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | ProjectOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Project Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Projects top bar | Top row of the page with the 'Projects' heading on the left and a 'New project' button (with a 16x16 icon) on the right. Approximately 1224x72. | ProjectOverviewPage | [View](./main-0.png) |
| Project filter tabs | Tab bar with two tabs, 'All' and 'Active', for selecting which projects are shown. Approximately 120x40. | ProjectOverviewPage | [View](./main-1.png) |
| Project card list | Grid of project cards, grouped as one contiguous list of 10 repeated cards (Harness, Fluora, BuildFlexity, Elan, Nudge, Harbor, Stepwise, Novaylo, Entrywise, RNG). Each card has a 40x40 initial-letter badge and a name line; cards for Harness, Fluora, BuildFlexity, and Nudge also show an 'Active' status line with a small 8x8 indicator. Cards are roughly 216x216, and the list is about 1224x472. | ProjectOverviewPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading text "Projects" (88x24) shown in the top bar to title the page. | Projects top bar | new | — | [View](./shared-0.png) |
| New project button | Button labeled "New project" (136x40). Contains a 16x16 icon and the label text. | Projects top bar | new | — | [View](./shared-1.png) |
| Filter tab group | Tab list (120x40) holding two filter tabs, All and Active, that filter the project list. | Project filter tabs | new | — | [View](./shared-2.png) |
| Filter tab | A single selectable tab labeled All (48x32) or Active (64x32) within the filter tab group. | Filter tab group | new | — | [View](./shared-3.png) |
| Project list | Unordered list container (1224x472) holding the ten project card entries in the content area. | Project card list | new | — | [View](./shared-4.png) |
| Project card | One project entry (216x216, or 224x216 for some entries). Shows a 40x40 letter tile, the project name, and a status badge on some entries (Harness, Fluora, BuildFlexity, Nudge). Entries without a badge show only the letter tile and name. | Project list | new | — | [View](./shared-5.png) |
| Card frame | Generic box (216x216 or 224x216) that encloses one project's content, the bordered or filled container each project card is built from. | Project card | new | — | [View](./shared-6.png) |
| Status badge | Small inline status label (184x16 wide container) reading "Active" with an 8x8 dot marker. Appears on the Harness, Fluora, BuildFlexity and Nudge cards. | Project card | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Project overview data store | Loads the signed-in owner's project overview list, keeps the last complete snapshot, and exposes loading and error state to the page. | ProjectOverviewPage | packages/hub/src/routes/tracker-overview/overviewClient.ts | changes |
| Project overview read endpoint | Owner-only GET endpoint that returns the stored project overview snapshot used to populate the project list. | Project overview data store | packages/hub/src/routes/api/tracker-overview/+server.ts | exists |
| Projects API client | Browser calls for project listing and project creation for the signed-in account. | Project overview data store, Create-project action | packages/hub/src/utils/projects-sessions/browserProjects.ts | exists |
| Create-project action | Mutation action behind the New project button: submits the create request, tracks pending state, and refreshes the project list on success. | ProjectOverviewPage | NEW | new |
| Project filter state | Holds the selected All or Active tab and returns the projects visible for that selection. | ProjectOverviewPage | NEW | new |
| Project card formatting helper | Pure helper that derives each project card's initial letter and active-status indicator from the project name and state. | ProjectOverviewPage | NEW | new |

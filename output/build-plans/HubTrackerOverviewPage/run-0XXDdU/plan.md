Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tracker Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Projects top bar | Top bar across the top of the main content area. Shows the Projects page title and holds the New project button, which is listed separately as a reusable control. | HubTrackerOverviewPage | [View](./main-0.png) |
| New project button | Reusable action button labeled New project with a 16px icon. It sits in the Projects top bar and starts creating a new project. | HubTrackerOverviewPage | [View](./main-1.png) |
| Filter tabs | Reusable tab list with two tabs, All and Active, placed between the top bar and the grid. Selecting a tab switches the grid between all projects and active projects only. | HubTrackerOverviewPage | [View](./main-2.png) |
| Projects grid | Grid of project cards in the main content area below the filter tabs. Holds one Project card per project; the approved design shows ten projects. | HubTrackerOverviewPage | [View](./main-3.png) |
| Project card | Reusable card repeated once per project inside the Projects grid. Shows a single-letter avatar and the project name, plus an Active marker (a small dot with the Active label) only for active projects; other cards show just the avatar and name. | HubTrackerOverviewPage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Action button | Labeled action button showing an icon and the text 'New project'. Generic kind that covers primary, secondary and plain action variants. Rough size 136x40. | Projects top bar, New project button | adapt | LabeledIconButton | [View](./shared-0.png) |
| Tab list | Container that groups the status filter tabs into one tab list in the Filter tabs section. Rough size 120x40. | Filter tabs | new | — | [View](./shared-1.png) |
| Status filter tab | Labeled tab showing the text 'All' or 'Active', used to filter the projects by status. Rough sizes 48x32 and 64x32. | Tab list, Filter tabs | adapt | StatusFilterChip | [View](./shared-2.png) |
| Item list | List container that holds the project cards as its repeated items in the Projects grid. Rough size 1224x472. | Projects grid | reuse | ItemList | [View](./shared-3.png) |
| Card frame | Boxed container around one project's content: a letter monogram, the project name and a status badge where one is shown. Rough size 216x216. | Item list, Project card | reuse | CardFrame | [View](./shared-4.png) |
| Status badge | Small status indicator combining a dot and the 'Active' label, shown inside project cards. | Project card | reuse | StatusBadge | [View](./shared-5.png) |
| Tab list tab | The tab inside Tab list, reading "Active". | Tab list | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Tracker overview API | Owner-only read endpoint that returns the stored Project Overview snapshot the Projects grid is built from. | Projects grid | packages/hub/src/routes/api/tracker-overview/+server.ts | exists |
| Tracker overview page client | Loads the project overview for the Projects page and supplies the project list that the grid and the New project flow use. | Projects grid, New project button | packages/hub/src/routes/tracker-overview/overviewClient.ts | changes |
| Browser projects API | Signed-in browser project calls used to create a new project from the New project button. | New project button | packages/hub/src/utils/projects-sessions/browserProjects.ts | exists |
| Project list filter state | Holds the selected All or Active tab that determines which projects the grid shows. | Filter tabs, Projects grid | NEW | new |
| Project list view helper | Pure helper that filters projects by the selected tab, derives each card's letter avatar, and marks which projects are active for the status marker. | Projects grid, Project card | NEW | new |
| New project create action | Starts project creation from the New project button and submits the new project through the browser project calls. | New project button | NEW | new |

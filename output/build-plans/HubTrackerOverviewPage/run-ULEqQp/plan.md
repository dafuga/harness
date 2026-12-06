Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tracker Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Projects top bar | Top row of the main content with the 'Projects' page title (h1) and a 'New project' button that includes a small icon. | HubTrackerOverviewPage | [View](./main-0.png) |
| Project filter tabs | Row beneath the top bar holding a two-option tab list, 'All' and 'Active', used to filter the project list below. | HubTrackerOverviewPage | [View](./main-1.png) |
| Project list | Wrapping grid of project cards below the filter tabs, ten cards in total. Each card shows a single-letter avatar (for example H for Harness and F for Fluora), the project name, and an 'Active' status label with a small status dot. | HubTrackerOverviewPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| New project button | Top bar create button, 136x40, with a 16px leading icon and the label New project. | Projects top bar | adapt | NewPlanButton | [View](./shared-0.png) |
| Status filter chip | Status filter item, 32px tall, labeled All or Active. The filter group shows two of them. | Project filter tabs | reuse | StatusFilterChip | [View](./shared-1.png) |
| Project card | Square repeated card for one project, 216x216, holding a project initial tile, the project name, and its status badge. | Project list | adapt | CardFrame | [View](./shared-2.png) |
| Project initial tile | 40x40 tile showing the project's first letter as its identity mark on each project card. | Project card | adapt | IconTile | [View](./shared-3.png) |
| Status badge | Compact status label with a small dot and text, showing Active on each project card. | Project card | reuse | StatusBadge | [View](./shared-4.png) |
| CardFrame | Card surface that holds each project's tile and name in the project list. | Project card | reuse | CardFrame | [View](./shared-5.png) |
| Project filter tabs tab | The tab inside Project filter tabs, reading "Active". | Project filter tabs | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Projects data source | Supplies the list of projects, each with its name and status, for the hub overview. | HubTrackerOverviewPage | packages/hub/src/components/projects-sessions/hubHomeClient.ts | changes |
| Project filter store | Holds the selected project filter (All or Active) and returns the projects that match it. | Project filter tabs, Projects grid | NEW | new |
| Project card mapper | Converts each project record into card display values: a one-letter initial taken from the project name and whether the project status is Active. | Projects grid, Project card | NEW | new |
| New project action | Handles presses of the New project button to begin creating a project. | Projects top bar | NEW | new |

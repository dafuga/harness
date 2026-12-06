Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tracker Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Projects header | Top bar of the page showing the 'Projects' page title and a 'New project' action button with a small icon. | HubTrackerOverviewPage | [View](./main-0.png) |
| Status filter | Tab row with two options, 'All' and 'Active', used to filter the project list by status. | HubTrackerOverviewPage | [View](./main-1.png) |
| Project list | Main list of projects containing 10 repeated entries. Each entry shows a one-letter badge, the project name, and an 'Active' status label with a small dot. The first two visible entries are Harness and Fluora. | HubTrackerOverviewPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| ActionButton | Create button labeled 'New project' with an icon in the top bar; adapted from the new-plan button. | Projects header | reuse | LabeledIconButton | [View](./shared-1.png) |
| StatusFilterChip | Tab chip for filtering projects by status, shown for 'All' and 'Active' in the tab row. | Status filter | reuse | StatusFilterChip | [View](./shared-2.png) |
| ItemList | Container list holding the repeating project cards. | Project list | reuse | ItemList | [View](./shared-3.png) |
| ProjectCard | Repeating project card showing an initial-letter tile, the project name, and an 'Active' status badge. | Project list | new | — | [View](./shared-4.png) |
| CardFrame | Card frame around the contents of each project card. | ProjectCard | reuse | CardFrame | [View](./shared-5.png) |
| IconTile | Small square tile showing a project's initial letter in place of an icon, placed before the project name. | ProjectCard | reuse | IconTile | [View](./shared-6.png) |
| StatusBadge | Small status label with a dot showing 'Active' under the project name. | ProjectCard | reuse | StatusBadge | [View](./shared-7.png) |
| Status filter tab | The tab inside Status filter, reading "Active". | Status filter | new | — | [View](./shared-0.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Projects data source | Loads the projects, with their names and active statuses, that the overview displays. | Projects grid | packages/hub/src/routes/api/tracker-overview/+server.ts | exists |
| Project status filter store | Holds which status filter (all projects or only active projects) is selected, shared by the filter tabs and the projects grid on every layout. | Project filter tabs, Projects grid | NEW | new |
| Project list view model | Applies the selected status filter to the projects and derives the display values each project card needs. | Projects grid | NEW | new |
| Create project action | Starts the new project flow when the top bar's new project button is pressed. | Projects top bar | NEW | new |

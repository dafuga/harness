Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tracker Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Projects title bar | Top bar of the main content area with the 'Projects' heading and a 'New project' button that includes a small icon. | HubTrackerOverviewPage | [View](./main-0.png) |
| Project list | Repeated project items forming one list (10 in total). This region shows 'Harness' and 'Fluora', each with a single-letter avatar, the project name, and an 'Active' status label with a small indicator. | HubTrackerOverviewPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| New project button | Create action in the Projects title bar labeled New project, with a 16x16 leading icon. | Projects title bar | adapt | NewPlanButton | [View](./shared-0.png) |
| Card frame | Square 216x216 frame around each project entry in the list. Repeated card for one project in the project list, showing its initial tile, its name, and an Active status badge only when that project is active. | Project list | reuse | CardFrame | [View](./shared-2.png) |
| Status badge | Small status label with a leading dot showing a project's state, such as Active. | Project list, Card frame | reuse | StatusBadge | [View](./shared-3.png) |
| Project initial tile | 40x40 tile showing a project's initial letter, such as H or F, in place of an icon. | Project list, Card frame | adapt | IconTile | [View](./shared-4.png) |
| Item list | List container that holds the project entries as repeated items. | Project list | reuse | ItemList | [View](./shared-5.png) |
| SegmentedControl | Segmented control switching between options (All / Active). | HubTrackerOverviewPage | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| projects api client | Fetches the hub's project records, each with a name and status, and sends requests to create new projects. | projects store, new project action | packages/hub/src/utils/projects-sessions/browserProjects.ts | changes |
| projects store | Loads project records when the overview opens, holds them with loading and error state, and reloads them after a new project is created. | project list view model, new project action | NEW | new |
| project status tab state | Holds which status tab (All or Active) is selected and updates it when a tab is chosen. | Projects status tabs, project list view model | NEW | new |
| project list view model | Turns stored project records into list entries with a display initial from each name and an active flag from each status, then keeps only the entries that match the selected status tab. | Projects grid | NEW | new |
| new project action | Handles the New project button by starting the create-project flow and, once a project is created through the projects api client, asks the projects store to reload. | Projects top bar | NEW | new |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/hub-tracker-overview-page/Desktop.html | 1440x600 | [View](./artboard-0.png) |
| desktop | dark | designs/hub-tracker-overview-page/Desktop.html | 1440x600 | [View](./artboard-0.dark.png) |
| tablet | light | — | — | not pictured: the approved design has no tablet artboard |
| tablet | dark | — | — | not pictured: the approved design has no tablet artboard |
| phone | light | designs/hub-tracker-overview-page/Phone.html | 390x760 | [View](./artboard-1.png) |
| phone | dark | designs/hub-tracker-overview-page/Phone.html | 390x760 | [View](./artboard-1.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| HubTrackerOverviewPage | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | — | — | [View](./artboard-1.png) | [View](./artboard-1.dark.png) |
| Projects title bar | [View](./main-0.png) | [View](./main-0.dark.png) | — | — | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| Project list | [View](./main-2.png) | [View](./main-2.dark.png) | — | — | [View](./main-1.phone.png) | [View](./main-1.phone.dark.png) |
| New project button | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| Card frame | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| Status badge | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| Project initial tile | [View](./shared-4.png) | [View](./shared-4.dark.png) | — | — | — | — |
| Item list | [View](./shared-5.png) | [View](./shared-5.dark.png) | — | — | — | — |
| SegmentedControl | [View](./shared-7.png) | [View](./shared-7.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |

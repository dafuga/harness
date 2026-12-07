Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tracker Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Project list | The main content of the hub overview: a list of project cards, ten in total. Each card shows a single-letter initial tile, the project name, and a status line with a small dot (Active for Harness, Fluora, and BuildFlexity). This slice covers the first four cards; the remaining six continue in the next region. | HubTrackerOverviewPage | [View](./main-0.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| SegmentedControl | Segmented control switching between options (All / Active). | Project list | new | — | [View](./shared-0.png) |
| CardFrame | Square card surface, about 216x216, that holds each project in the list. | ProjectCard | reuse | CardFrame | [View](./shared-1.png) |
| ProjectCard | Repeated project card in the list: monogram tile, project name, and an optional status badge inside a card frame. The Elan card shows only its name, with no status badge. | Project list | new | — | [View](./shared-2.png) |
| ProjectMonogram | 40x40 tile showing the project's first letter (H, F, B, E) in place of an icon. | ProjectCard | new | — | [View](./shared-3.png) |
| StatusBadge | Small status label with a leading 8x8 dot and the text "Active" under the project name. | ProjectCard | reuse | StatusBadge | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Project list data source | Loads the projects shown on the overview. Each project has an identifier, a name, and an optional status. Does no filtering; the overview store applies the selected filter to these results. | Projects grid, HubTrackerOverviewPage | packages/hub/src/routes/api/tracker-overview/+server.ts | exists |
| Project overview store | Holds the loaded projects and the selected status filter, which starts on All. Exposes the projects that match the current filter (All shows every project; Active shows only projects whose status counts as Active) and an action that changes the filter when a filter tab is chosen. Loads the project list when the overview opens. | Status filter tabs, Projects grid, HubTrackerOverviewPage | NEW | new |
| Project status rules | Defines which project statuses count as Active. A project with no status is not treated as Active and shows no status text. Used by the overview store for the Active filter and by the project card for the status it shows. | Project overview store, Project card | NEW | new |
| Project card view model | Turns one project record into the values a project card needs: the uppercase first letter of the name for the avatar (Harness gives H, Elan gives E), the name itself, and the status to show when the project has one. | Project card | NEW | new |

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
| Project list | [View](./main-0.png) | [View](./main-0.dark.png) | — | — | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| SegmentedControl | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| CardFrame | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| ProjectCard | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| ProjectMonogram | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| StatusBadge | [View](./shared-4.png) | [View](./shared-4.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Page header | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |

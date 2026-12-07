Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tracker Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Project list | Page-specific list of hub projects, rendered as one card per project. The page has 10 cards; this region shows the first four (Harness, Fluora, BuildFlexity, Elan) and the list continues in the next region. Each card has a first-letter badge, the project name, and an Active status label with a small status icon, except the Elan card, which shows no status label. The repeated cards are grouped into this single section. The All/Active tab row above the list is a shared control and is not part of this section. | HubTrackerOverviewPage | [View](./main-0.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Status filter chip | Status filter option shown as a tab above the project list. The two options are All and Active. | Project list | reuse | StatusFilterChip | [View](./shared-0.png) |
| Card frame | Square card, about 216x216, that wraps each project's monogram, name, and status in the project list. Repeated card entry in the Project list showing a monogram tile, the project name, and an optional status badge. | Project list | reuse | CardFrame | [View](./shared-1.png) |
| Monogram tile | About 40x40 tile holding a project's single-letter monogram (H, F, B, E) at the top of each project card. | Project list, Card frame | adapt | IconTile | [View](./shared-2.png) |
| Status badge | Dot-marked status label reading Active, shown under a project name inside its card. | Project list, Card frame | reuse | StatusBadge | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub projects data source | Supplies the hub's projects, each with its name and status, to the overview page. Provides the full project list so the projects grid and the status filter both work from the same data. | HubTrackerOverviewPage, Projects grid | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | changes |
| Plan status filter controller | Holds which status filter is selected (showing all projects or only active ones) and returns the projects that match it, so the filter tabs and the projects grid stay in sync. | HubTrackerOverviewPage, Status filter tabs, Projects grid | PLANNED:HubPlansPage | reuse-planned |
| Project display helpers | Helper functions that derive the single-letter mark for a project from its name and decide whether a project counts as active for the status filter and projects grid. | Projects grid, Project status filter | NEW | new |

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
| Status filter chip | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| Card frame | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| Monogram tile | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| Status badge | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Page header | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |

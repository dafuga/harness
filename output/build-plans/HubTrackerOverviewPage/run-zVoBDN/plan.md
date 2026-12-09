Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tracker Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Projects grid | List of repeated project cards in a grid, each showing a single-letter marker, a project name (Harness, Fluora, BuildFlexity, Elan) and an Active status label with a dot indicator. | HubTrackerOverviewPage | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| CardFrame | Square project card frame in the projects grid | Projects grid | reuse | CardFrame | [View](./shared-1.png) |
| IconTile | 40x40 letter tile showing the project initial | Projects grid | reuse | IconTile | [View](./shared-2.png) |
| StatusChip | Active status label with dot indicator shown on project cards | Projects grid | reuse | StatusChip | [View](./shared-3.png) |
| SegmentedControl | Segmented control switching between options (All / Active). | HubTrackerOverviewPage | reuse | SegmentedControl | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Projects Store | Loads and holds the project collection displayed in the overview grid. | HubTrackerOverviewPage | NEW | new |
| Project Filter Controller | Tracks the selected status filter and provides the matching project subset. | HubTrackerOverviewPage | NEW | new |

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
| Projects grid | [View](./main-1.png) | [View](./main-1.dark.png) | — | — | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| CardFrame | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| IconTile | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| StatusChip | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| SegmentedControl | [View](./shared-4.png) | [View](./shared-4.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Page header | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |

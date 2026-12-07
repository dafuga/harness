Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubComputerDetailDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubComputerDetailDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubComputerDetailDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Computer Detail Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Computer health | Health summary for the computer. Shows a status line ('High CPU · Low free memory'), a line of current CPU and RAM readings against their targets ('CPU 84% / 75% · RAM 89% / 80% target'), and a recommendation with an icon ('Pause heavy builds until memory drops below 80%.'). | HubComputerDetailDialog | [View](./main-0.png) |
| Resource usage | Current resource readings in three rows, each with a label and a value: RAM ('4.2 GB free of 32 GB'), CPU · 1 minute ('6.4 load / 8 cores · 2 estimated free cores'), and Startup disk ('48 GB free'). | HubComputerDetailDialog | [View](./main-1.png) |
| Running sessions | Heading 'Running sessions' followed by a session entry that links to 'Review hub layout' with its source shown as 'From Chief of Staff', then a note reading '2 without listed details'. | HubComputerDetailDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| CardFrame | Card surface that frames each stacked dialog section with matching width and inner padding. | Computer health, Resource usage, Running sessions | reuse | CardFrame | [View](./shared-0.png) |
| LabelValuePair | Row with a label on the left and its value on the right, repeated for RAM, CPU load, and startup disk readings. | Resource usage | reuse | LabelValuePair | [View](./shared-1.png) |
| SessionCard | Repeated running session row with a linked session title and an origin line such as From Chief of Staff. | Running sessions | reuse | SessionCard | [View](./shared-2.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Computer detail data source | Supplies the selected computer's name and its current readings: CPU utilization against its threshold, one-minute load against core count, RAM utilization against its target, free and total memory, and free space on the startup disk. | HubComputerDetailDialog, Health summary section, Resource breakdown section | NEW | new |
| Computer health evaluator | Derives the computer's health flags (high CPU and low free memory) from its readings and thresholds, the memory advice to pause heavy builds until memory drops below the RAM target, and the estimated number of free CPU cores from one-minute load and core count. | Health summary section, Resource breakdown section | NEW | new |
| Resource value formatter | Formats readings into consistent display values: utilization percentages shown with their threshold or target, memory and disk amounts in gigabytes with totals, and load shown against core count. | Health summary section, Resource breakdown section | NEW | new |
| Running sessions data source | Lists the sessions running on the selected computer, each with its title, the source that started it, and a destination for opening it, and counts the sessions that have no listed details. | Running sessions section | NEW | new |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/hub-computer-detail-dialog/Desktop.html | 1440x960 | [View](./artboard-0.png) |
| desktop | dark | designs/hub-computer-detail-dialog/Desktop.html | 1440x960 | [View](./artboard-0.dark.png) |
| tablet | light | — | — | not pictured: the approved design has no tablet artboard |
| tablet | dark | — | — | not pictured: the approved design has no tablet artboard |
| phone | light | designs/hub-computer-detail-dialog/Phone.html | 390x1000 | [View](./artboard-1.png) |
| phone | dark | designs/hub-computer-detail-dialog/Phone.html | 390x1000 | [View](./artboard-1.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| HubComputerDetailDialog | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | — | — | [View](./artboard-1.png) | [View](./artboard-1.dark.png) |
| Computer health | [View](./main-0.png) | [View](./main-0.dark.png) | — | — | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| Resource usage | [View](./main-1.png) | [View](./main-1.dark.png) | — | — | [View](./main-1.phone.png) | [View](./main-1.phone.dark.png) |
| Running sessions | [View](./main-2.png) | [View](./main-2.dark.png) | — | — | [View](./main-2.phone.png) | [View](./main-2.phone.dark.png) |
| CardFrame | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| LabelValuePair | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| SessionCard | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Dialog frame | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |
| Page header | [View](./layout-2.png) | [View](./layout-2.dark.png) | — | — | — | — |

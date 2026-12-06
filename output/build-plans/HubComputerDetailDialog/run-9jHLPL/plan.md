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
| Health summary | Status block at the top of the content showing the headline 'High CPU · Low free memory', the readings 'CPU 84% / 75% · RAM 89% / 80% target', and an icon with the recommendation 'Pause heavy builds until memory drops below 80%.' | HubComputerDetailDialog | [View](./main-0.png) |
| Resource usage | Unheaded group of three repeated metric rows: 'RAM' with '4.2 GB free of 32 GB', 'CPU · 1 minute' with '6.4 load / 8 cores · 2 estimated free cores', and 'Startup disk' with '48 GB free'. | HubComputerDetailDialog | [View](./main-1.png) |
| Running sessions | Section headed 'Running sessions' with a session entry that links to 'Review hub layout' and is labeled 'From Chief of Staff', followed by the note '2 without listed details'. | HubComputerDetailDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| LabelValuePair | Label and value row in the Resource usage list for RAM, CPU · 1 minute, and Startup disk, each showing a short label and its value. | Resource usage | reuse | LabelValuePair | [View](./shared-0.png) |
| SessionCard | Running session row in the Running sessions list, showing the session title link Review hub layout and its source From Chief of Staff. | Running sessions | reuse | SessionCard | [View](./shared-1.png) |
| Resource usage row | One row of the repeated group in Resource usage, which keeps the frame and composes the rows. | Resource usage | reuse | DetailRow | [View](./shared-2.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| ComputerDetailApiClient | Requests the detail snapshot for one computer, covering its health readings, resource figures, and running sessions. | ComputerDetailStore | NEW | new |
| ComputerDetailStore | Holds the detail loaded for the selected computer, along with its loading and error state, so the dialog sections render from one source. | HubComputerDetailDialog | NEW | new |
| ComputerHealthEvaluator | Compares CPU and memory readings with their target thresholds to derive health status labels and the build-pause advice. | Health summary section | NEW | new |
| ResourceUsageFormatter | Derives and formats display-ready memory, disk, and CPU figures from raw readings, including an estimated count of free CPU cores from load and core count. | Health summary section, Resource usage section | NEW | new |
| RunningSessionsSummary | Splits a computer's running sessions into those with listed details, each with its origin and link target, and a count of sessions without listed details. | Running sessions section | NEW | new |
| SessionLinkBuilder | Builds the in-app destination that a running session's link navigates to. | RunningSessionsSummary | NEW | new |

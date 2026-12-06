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
| Capacity status | Opens the dialog body. Shows the pressure reasons, CPU and RAM usage each against its target value, and an icon with the overall pressure message. | HubComputerDetailDialog | [View](./main-0.png) |
| Resource usage | Lists RAM with free and total gigabytes, CPU · 1 minute with the 1-minute load against cores and estimated free cores, and startup disk with free gigabytes. | HubComputerDetailDialog | [View](./main-1.png) |
| Running sessions | Heading with a list of sessions running on the computer. Each entry shows a linked session title and its origin, followed by a line for running sessions without listed details. | HubComputerDetailDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Card surface that groups one dialog section's content. Three instances stack in the dialog body at matching width, one each for Capacity status, Resource usage, and Running sessions. | Capacity status, Resource usage, Running sessions | reuse | CardFrame | [View](./shared-0.png) |
| Label value pair | Single row showing a resource metric label beside its value (RAM, CPU · 1 minute, Startup disk). Three rows sit inside the Resource usage card. | Resource usage | reuse | LabelValuePair | [View](./shared-1.png) |
| Session card | Row item for one running session, showing the session title as a link and a 'From {origin}' source line. Sessions without listed details are summarized by a count line instead. | Running sessions | reuse | SessionCard | [View](./shared-2.png) |
| Resource usage row | One row of the repeated group in Resource usage, which keeps the frame and composes the rows. | Resource usage | reuse | DetailRow | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Computer detail data source | Loads the detail record for the selected computer: its name, current CPU and RAM usage with their target values, free and total memory, free space on the startup disk, 1-minute CPU load, and core count. | HubComputerDetailDialog | NEW | new |
| Running sessions data source | Loads the sessions running on the selected computer, giving each session's title, origin, and link target, plus the number of running sessions that have no listed details. | HubComputerDetailDialog | NEW | new |
| Capacity pressure helper | Compares CPU and RAM usage against their targets to produce the pressure reasons and overall pressure message, and estimates free cores from the 1-minute load and core count. | HubComputerDetailDialog | NEW | new |
| Resource value formatter | Formats percentages, gigabyte amounts (free and total), and load-versus-core values into display text for the dialog. | HubComputerDetailDialog | NEW | new |

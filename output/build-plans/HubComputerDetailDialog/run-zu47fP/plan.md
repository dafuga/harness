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
| Computer status | Top summary block of the computer detail dialog. Shows the reason line ("{reason} · {reason}"), the CPU and RAM usage line against targets, and a pressure row with an icon and the "{pressure message}" text. | HubComputerDetailDialog | [View](./main-0.png) |
| Resource usage | Stacked list of three resource rows: RAM ("{free} GB free of {total} GB"), CPU · 1 minute ("{load} load / {cores} · {free} estimated free cores"), and Startup disk ("{free} GB free"). Each row pairs a label with its value. | HubComputerDetailDialog | [View](./main-1.png) |
| Running sessions | Section with the "Running sessions" heading and a list of running session entries. Each entry has a clickable session title link and a "From {origin}" label. Ends with a "{count} without listed details" note for sessions that have no listed details. | HubComputerDetailDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Box around grouped content that wraps each card-level group in the dialog body, 584px wide in the primary design. It is the generic container from which the three specific cards are built. | Status summary card, Resource breakdown card, Sessions card | new | — | [View](./shared-0.png) |
| Status summary card | Card built from Card frame at the top of the Computer status section. It contains the reason line '{reason} · {reason}', the 'CPU {cpu}% / {cpu target}% · RAM {ram}% / {ram target}% target' line, and a pressure message row with a 16x16 icon and the '{pressure message}' text. | Computer status | new | — | [View](./shared-1.png) |
| Resource breakdown card | Card built from Card frame in the Resource usage section. It contains the Resource metrics list covering RAM, CPU · 1 minute and Startup disk. | Resource usage | new | — | [View](./shared-2.png) |
| Sessions card | Card built from Card frame in the Running sessions section. It contains the Section heading 'Running sessions', the Session list, and the '{count} without listed details' text line. | Running sessions | new | — | [View](./shared-3.png) |
| Status badge | Small badge in the header of the Computer status section, 88x24, showing the '{status}' text next to a small 8x8 graphic. | Computer status | new | — | [View](./shared-4.png) |
| Section heading | Heading element (h2, 552x24) that titles a content group. In the primary design it shows 'Running sessions'. | Sessions card | new | — | [View](./shared-5.png) |
| Resource metrics list | List of label and value rows inside the Resource breakdown card. Its rows are RAM, CPU · 1 minute and Startup disk. | Resource breakdown card | new | — | [View](./shared-6.png) |
| Label and value pair | Repeated row that pairs a label span with a value span. Labels are 'RAM', 'CPU · 1 minute' and 'Startup disk'. Values are '{free} GB free of {total} GB', '{load} load / {cores} · {free} estimated free cores' and '{free} GB free'. The label spans are 32px, 96px and 80px wide and the value spans are 176px, 312px and 88px wide. | Resource metrics list | new | — | [View](./shared-7.png) |
| Session list | Container for the running session entries, placed below the Section heading inside the Sessions card. In the primary design it holds one Session row. | Sessions card | new | — | [View](./shared-8.png) |
| Session row | Repeated row for one running session. It contains a session title link ('{session title}', 96x24) and a 'From {origin}' span (96x24). | Session list | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub Home snapshot store | Shares one Hub Home reading and its snapshot cache so the dialog reads the selected computer from live data. | Computer detail dialog content | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Hub Home reading refresh | Starts and refreshes the signed-in Home reading while the dialog is open and keeps the last complete snapshot. | Hub Home snapshot store | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Linked computer detail read | Reads the selected linked computer's CPU and RAM usage, targets, pressure reasons, startup disk and running session details for the dialog. | Hub Home reading refresh | packages/hub/src/components/projects-sessions/hubHomeReads.ts | changes |
| Linked computer Home service | Reads the Home view of each online linked computer over the encrypted device connection. | Linked computer detail read | packages/hub/src/services/networking-security/LinkedHomeService.ts | exists |
| Computer capacity formatter | Pure helper that formats CPU and RAM usage against targets, joins pressure reasons, and derives free RAM, startup disk space and estimated free cores. | Computer detail dialog content | NEW | new |
| Running sessions grouping helper | Pure helper that orders running sessions with their origin and counts the sessions that have no listed details. | Running sessions list | NEW | new |
| Open running session action | Takes a clicked running session to its session chat, reusing the existing follow path for session links. | Running sessions list | packages/hub/src/components/projects-sessions/followNeedsLink.svelte.ts | changes |
| Computer detail dialog controller | Owns which computer is open in the dialog, opening it for a chosen computer and clearing the selection on close. | HubComputerDetailDialog | NEW | new |

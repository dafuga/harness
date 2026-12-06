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
| Health summary | Covers e197: the pressure reasons line (e198), the CPU and RAM percentages against their targets (e199), and the pressure message row with its icon (e200, e201, e204). | HubComputerDetailDialog | [View](./main-0.png) |
| Capacity | Covers e205: three repeated label-and-value rows (e206, e209, e212) showing RAM as GB free of GB total, CPU load over one minute with estimated free cores, and startup disk GB free. | HubComputerDetailDialog | [View](./main-1.png) |
| Running sessions | Covers e215: the 'Running sessions' heading (e216), one row per listed session with a title link and a 'From {origin}' label (e217, e218, e219), and the count of sessions without listed details (e220). | HubComputerDetailDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Bordered or filled box that wraps the content of a page section. Health summary, Capacity and Running sessions each sit inside one of these boxes. | Health summary, Capacity, Running sessions | reuse | CardFrame | [View](./shared-0.png) |
| Label and value pair | Pairs a short label with a value. Repeats three times in Capacity: RAM with '{free} GB free of {total} GB', CPU · 1 minute with '{load} load / {cores} · {free} estimated free cores', and Startup disk with '{free} GB free'. | Capacity | reuse | LabelValuePair | [View](./shared-1.png) |
| Session list | Group of running-session entries that sits under the Running sessions heading. The primary design shows one entry; the count line below it is plain text outside the list. | Running sessions | reuse | ItemList | [View](./shared-2.png) |
| Session row | Wide horizontal strip for one running session. Holds a session title link and a 'From {origin}' caption. It is named a row because it is a wide strip rather than a boxy card, so the SessionCard name does not match it. | Session list | adapt | TextInput | [View](./shared-3.png) |
| Capacity row | One row of the repeated group in Capacity, which keeps the frame and composes the rows. | Capacity | reuse | DetailRow | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Computer detail store / controller | Holds which linked computer the detail dialog shows, tracks its open and closed state, and exposes that computer's loading, unavailable, and no-access states. | Computer detail dialog content | NEW | new |
| Linked computer detail API | Reads one linked computer's Home view for the open dialog and discards replies that no longer match the computer on screen. | Computer detail store / controller | packages/hub/src/components/projects-sessions/hubHomeReads.ts | changes |
| Linked computer Home view source | Supplies a linked computer's Home view over the encrypted device connection for the detail read. | Linked computer detail API | packages/hub/src/services/networking-security/LinkedHomeService.ts | exists |
| Hub Home snapshot context | Shares the signed-in Hub Home reading, its last complete snapshot, and live updates with the open dialog through Svelte context. | Computer detail store / controller | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Computer health wording helper | Formats a computer's status, pressure reasons, CPU and RAM targets, pressure message, and capacity figures into display text. | Computer detail dialog content, Capacity section | NEW | new |
| Running sessions grouping helper | Splits a computer's running sessions into listed sessions with their title link and origin, and counts the rest as without listed details. | Running sessions section | NEW | new |

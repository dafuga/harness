Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubWorkDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubWorkDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubWorkDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Work Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Work list toolbar | First row inside the dialog (680x48), above the work list. Holds the sort options 'Soonest first' and 'By project' (button group e199) and the 'Show done' option (e202). | HubWorkDialog | [View](./main-0.png) |
| Work item list | List container (640x584) below the toolbar that groups the repeated work item rows e204, e209, e214, e219 and e224 into one section. Each row has a title, a three-part dot-separated meta line (for example 'Nudge · Chief of Staff · Needs you') and a due-time label (e208, e213, e218, e223, e228: 'overdue 20m', 'in 25m', 'in 1h', 'in 6h', 'tomorrow 07:00'). | HubWorkDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| StatusBadge | Trailing due-time badge on each work item row, showing states such as 'overdue 20m', 'in 25m', 'in 1h', 'in 6h', and 'tomorrow 07:00'. | Work item list | reuse | StatusBadge | [View](./shared-1.png) |
| StatusFilterChip | 'Show done' toggle chip in the work list toolbar that shows or hides completed work items. | Work list toolbar | reuse | StatusFilterChip | [View](./shared-2.png) |
| SegmentedControl | Segmented control switching between options (Soonest first / By project). | Work list toolbar | new | — | [View](./shared-3.png) |
| Work item list row | One row of the repeated group in Work item list, which keeps the frame and composes the rows. | Work item list | new | — | [View](./shared-4.png) |
| HubWorkDialog button | The button inside HubWorkDialog, reading "×". | HubWorkDialog | reuse | IconButton | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Work items data source | Supplies the hub's in-progress work items to the dialog, each with its title, project, owner, status, due time, and done state. | Visible work list builder | NEW | new |
| Work list view state | Holds the selected sort order (by soonest due time or by project name) and whether done items are shown, and updates them when the sort or show-done controls change. | Visible work list builder, Sort mode control, Show done toggle | NEW | new |
| Visible work list builder | Builds the list shown in the dialog from the loaded items: hides done items unless show-done is on, then orders the remaining items by soonest due time or by project name. | Work list section | NEW | new |
| Relative due time formatter | Converts each item's due timestamp into a relative label against the current time (overdue by a duration, due in minutes or hours, or a day name with clock time for later days) and reports whether the item is overdue. | Due time badge | NEW | new |
| Current time clock | Provides the current time to the relative due time formatter and keeps it updating while the dialog is open so due labels stay accurate. | Relative due time formatter | NEW | new |
| Work item meta line formatter | Builds the three-part summary line shown under each work item title (lane or project, assigned agent, and status) from the item's fields, so every work row formats that line the same way. | Work list rows in the Work in progress dialog | NEW | new |

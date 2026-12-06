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
| Work list toolbar | The top row of the dialog body, placed directly above the work list. It holds the ordering choices 'Soonest first' and 'By project', followed by a 'Show done' option. | HubWorkDialog | [View](./main-0.png) |
| Work list | The main content area below the toolbar. It groups five repeated work items, each showing a title, a 'project · owner · status' line, and a due label. The due labels currently read 'overdue 20m', 'in 25m', 'in 1h', 'in 6h', and 'tomorrow 07:00'. | HubWorkDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| TextButton | Text option buttons for the work list sort order, Soonest first and By project, shown side by side as a two-option group. | Work list toolbar | adapt | TextButton | [View](./shared-0.png) |
| StatusFilterChip | Show done chip in the toolbar that toggles whether completed work items are shown. | Work list toolbar | reuse | StatusFilterChip | [View](./shared-1.png) |
| ItemList | Container that stacks the work item rows in the work list. | Work list, HubWorkDialog | reuse | ItemList | [View](./shared-2.png) |
| CanvasListRow | Work item row with a title, a project · owner · status line, and a trailing due-time badge; repeated for each work item. | Work list, HubWorkDialog | reuse | CanvasListRow | [View](./shared-3.png) |
| StatusBadge | Trailing due-time badge on each work item row, such as overdue 20m, in 25m, in 1h, in 6h, or tomorrow 07:00. | Work list | reuse | StatusBadge | [View](./shared-4.png) |
| DayChip | Small chip at the trailing edge of each work row showing a short day label such as tomorrow, Mon, Tue, Wed, or Thu. | HubWorkDialog, Work list | new | — | [View](./shared-5.png) |
| HubWorkDialog button | The button inside HubWorkDialog, reading "×". | HubWorkDialog | adapt | IconOnlyCloseButton | [View](./shared-6.png) |
| TextButton button | The button inside TextButton, reading "Soonest first". Also covers "By project". (Size variant: 88x27) (Style variant: By project [plain]) | TextButton | reuse | TextButton | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Work items data source | Supplies the work items for this dialog, each with title, project, owner, status, due time, and done flag. Includes done items so they can be revealed on request. | HubWorkDialog | NEW | new |
| Work list view state | Holds the ordering mode (soonest first or by project) and the show-done flag, and updates the list when either changes. | Sort mode control, Show done toggle, Work in progress list | NEW | new |
| Work item ordering | Builds the displayed list from the work items and view state: hides done items unless shown, orders by soonest due time, or groups items under their project in by-project mode. | Work in progress list | NEW | new |
| Due time formatter | Turns each item's due time into a short relative phrase measured against the current time, covering past-due, minutes, hours, and next-day clock times. | Due badge | NEW | new |
| Current time source | Supplies the current time that due phrases are measured against, kept up to date while the dialog is open so relative times stay accurate. | Due time formatter | NEW | new |
| Work item status presenter | Maps each work item status value to its display label and a tone category (such as in progress versus blocked) so every row shows consistent status text and emphasis. | Work item row | NEW | new |
| Work item subtitle formatter | Builds the secondary line for a work item from its source name, agent name, and status label, joined with the middle-dot separator and skipping any empty parts. | Work item row | NEW | new |

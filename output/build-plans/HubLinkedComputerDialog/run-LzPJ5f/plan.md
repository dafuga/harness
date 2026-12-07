Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubLinkedComputerDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubLinkedComputerDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubLinkedComputerDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | HubLinkedComputerDialog | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-3.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Linked Computer Dialog | The complete approved page. | — | [View](./artboard-0.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| DetailsList | Stacked list of label-value detail lines for the linked computer (Status, Trust, Sign-in region, Last seen, Linked). | HubLinkedComputerDialog | reuse | DetailsList | [View](./shared-0.png) |
| DetailRow | Repeated 48px detail line with a label column and a wider value column, one row per linked computer field. | DetailsList | reuse | DetailRow | [View](./shared-1.png) |
| StatusBadge | Compact status tag with a leading dot or icon, used for the Online and Approved values. | DetailRow | reuse | StatusBadge | [View](./shared-2.png) |
| ActionButton | Action button with a leading icon and text label that unlinks the computer, shown as Unlink computer. Also covers "Rename". (Size variant: 119x45) | HubLinkedComputerDialog | reuse | LabeledIconButton | [View](./shared-3.png) |
| HubLinkedComputerDialog button | The button inside HubLinkedComputerDialog, reading "Close". | HubLinkedComputerDialog | reuse | IconOnlyCloseButton | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| LinkedComputerStore | Holds the record of the linked computer the dialog was opened for. Loads it and exposes its name, platform, connection status, trust level, biometric sign-in flag, sign-in region, last seen time, and link date, along with loading and error state. | HubLinkedComputerDialog, LinkedComputerActions | NEW | new |
| LinkedComputerApi | API client for one linked computer. Fetches its details by identifier, renames it, and removes its link. Returns results and errors to callers and holds no UI state. | LinkedComputerStore, LinkedComputerActions | NEW | new |
| LinkedComputerActions | Controller for the dialog's commands on the linked computer. Starts the rename flow for the current computer. For unlink, sends the request, clears the computer from the store on success, and signals the dialog to close. Passes failures back so the dialog can report them. | HubLinkedComputerDialog | NEW | new |
| LinkedComputerStatusMapper | Helper that converts the computer's raw connection status, trust level, and biometric sign-in flag into display-ready state values for the dialog. | HubLinkedComputerDialog | NEW | new |
| TimestampFormatter | Helper that formats the last seen time as relative text when the activity is recent, otherwise as a short calendar date. Formats the link date as a short calendar date. | HubLinkedComputerDialog | NEW | new |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/hub-linked-computer-dialog-redraw/Desktop.html | 1440x900 | [View](./artboard-0.png) |
| desktop | dark | designs/hub-linked-computer-dialog-redraw/Desktop.html | 1440x900 | [View](./artboard-0.dark.png) |
| tablet | light | designs/hub-linked-computer-dialog-redraw/Tablet.html | 834x1194 | [View](./artboard-1.png) |
| tablet | dark | designs/hub-linked-computer-dialog-redraw/Tablet.html | 834x1194 | [View](./artboard-1.dark.png) |
| phone | light | designs/hub-linked-computer-dialog-redraw/Phone.html | 390x844 | [View](./artboard-2.png) |
| phone | dark | designs/hub-linked-computer-dialog-redraw/Phone.html | 390x844 | [View](./artboard-2.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| HubLinkedComputerDialog | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | [View](./artboard-1.png) | [View](./artboard-1.dark.png) | [View](./artboard-2.png) | [View](./artboard-2.dark.png) |
| DetailsList | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| DetailRow | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| StatusBadge | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| ActionButton | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| HubLinkedComputerDialog button | [View](./shared-4.png) | [View](./shared-4.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Dialog frame | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |
| Page header | [View](./layout-2.png) | [View](./layout-2.dark.png) | — | — | — | — |
| Phone tab bar | — | — | — | — | [View](./layout-3.png) | [View](./layout-3.dark.png) |

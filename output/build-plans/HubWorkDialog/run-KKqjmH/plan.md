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
| Work list toolbar | Top bar of the dialog body, above the work item list. Holds the sort order control (Soonest first, By project) and the Show done control. This is ordinary page content, not part of the dialog header. | HubWorkDialog | [View](./main-0.png) |
| Work item list | Dialog body below the toolbar, holding the 11 repeated work item rows stacked in one list. Each row uses the Work item row control. | HubWorkDialog | [View](./main-1.png) |
| Sort order control | Two side-by-side buttons, Soonest first and By project, in the toolbar that choose how work items are ordered. | HubWorkDialog | [View](./main-2.png) |
| Show done control | Labeled Show done control in the toolbar, placed after the sort order control, that controls whether completed items appear in the work item list. | HubWorkDialog | [View](./main-3.png) |
| Work item row | Single repeated item in the work item list: the item title on the first line, a secondary line of three middle-dot separated fields ending in a status (Needs you, In progress, or Blocked), and a relative due label at the trailing edge. Due labels take forms such as overdue with a duration, minutes or hours until due, tomorrow with or without a time, or a weekday. | HubWorkDialog | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Action button | Button kind used for the sort options in the sort order control, shown here as text-only buttons labelled 'Soonest first' and 'By project' with no icon. The kind also covers primary and secondary variants, which do not appear in this design. (Size variant: 88x26) (Style variant: By project [plain]) | Sort order control | adapt | TextButton | [View](./shared-0.png) |
| Filter chip | Labelled filter control in the work list toolbar that reads 'Show done'. In the approved design it is a text-only span with no child elements, so it shows only its label. | Show done control | adapt | StatusFilterChip | [View](./shared-1.png) |
| Task list | Container for the repeated task rows of the work item list. It shows no visible text of its own. | Work item list | reuse | ItemList | [View](./shared-2.png) |
| Task row | Repeated wide strip for one work item. Shows a title line, a dot-separated meta line such as 'Nudge · Chief of Staff · Needs you', and a due-time status badge. | Task list | new | — | [View](./shared-3.png) |
| Status badge | Short text badge inside a task row showing due timing or overdue state, such as 'overdue 20m', 'in 25m', 'tomorrow 07:00' or the weekday 'Mon'. | Task row | reuse | StatusBadge | [View](./shared-4.png) |
| Task list row | One row of the repeated group in Task list, which keeps the frame and composes the rows. | Task list | new | — | [View](./shared-5.png) |
| HubWorkDialog button | The button inside HubWorkDialog, reading "×". | HubWorkDialog | adapt | IconOnlyCloseButton | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Work items API | Reads the signed-in account's Hub Home projection and exposes its work items only when the account is granted access. | Work items store | packages/hub/src/components/projects-sessions/hubHomeClient.ts | changes |
| Work items store | Starts and refreshes the signed-in Hub Home reading so it carries the work items, and keeps the last complete set for the work list to render. | Shared Hub Home context | packages/hub/src/components/projects-sessions/hubHomeReading.ts | changes |
| Shared Hub Home context | Shares the one Hub Home reading, its snapshot cache, and live updates with the work dialog, so the dialog does not open a second read. | Work dialog state controller | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Work list sort, group, and filter helper | Pure helpers that drop done items unless the show-done choice is on, order items soonest due first with overdue items leading, group items by project for the by-project order, and total the tasks and projects shown. | Work dialog state controller | NEW | new |
| Due-time label formatter | Pure formatter that turns each item's due time and the current time into its relative due label, covering overdue, minutes or hours away, tomorrow, and weekday forms. | Work dialog state controller | NEW | new |
| Work dialog state controller | Holds the sort mode and the show-done choice, starts a current-time tick when the dialog opens and stops it on close, and derives the visible rows and due labels from the shared context and the helpers. | HubWorkDialog | NEW | new |

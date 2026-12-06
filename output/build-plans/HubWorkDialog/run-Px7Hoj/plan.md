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
| Sort control | Two buttons, 'Soonest first' and 'By project' (about 200x32 group), in the top row. Chooses the order of the work list. | HubWorkDialog | [View](./main-0.png) |
| Show done toggle | 'Show done' control (about 88x32) in the top row, after the sort control. Shows or hides completed tasks in the work list. | HubWorkDialog | [View](./main-1.png) |
| Work list | Container (about 640x600) of 11 stacked task rows, grouped as one section. Each row has a task title, a meta line of project · agent · status (Needs you, In progress, Blocked), and a due label on the right (for example overdue 20m, in 25m, in 1h, tomorrow 07:00, tomorrow, or a weekday). | HubWorkDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Action button | Text-only button (no icon) used for the sort options in the sort control. Visible labels: 'Soonest first' and 'By project'. Only the plain variant appears on this design; primary and secondary variants are not visible. (Size variant: 88x27) (Style variant: By project [plain]) | Sort control | adapt | TextButton | [View](./shared-0.png) |
| Toggle | On/off toggle with the visible label 'Show done', placed in the same toolbar as the sort control. | Show done toggle | new | — | [View](./shared-1.png) |
| Task list | List container that holds the task rows shown in the work list, with one task row per visible task. | Work list | adapt | ItemList | [View](./shared-2.png) |
| Task row | Wide row for a single task. Shows the task title (for example 'Approve the Nudge production window'), a second text line with project, owner and status (for example 'Nudge · Chief of Staff · Needs you'), and one due badge alongside the title block. | Task list | adapt | ReminderRow | [View](./shared-3.png) |
| Due badge | Small label showing when a task is due, for example 'overdue 20m', 'in 25m', 'in 1h', 'in 6h', 'tomorrow 07:00', 'tomorrow', or a weekday such as 'Mon', 'Tue', 'Wed' or 'Thu'. The 'overdue 20m' label is the only overdue one. | Task row | adapt | StatusBadge | [View](./shared-4.png) |
| Task list row | One row of the repeated group in Task list, which keeps the frame and composes the rows. | Task list | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Work items store / API | Loads the signed-in account's open and done work items across projects, keeps the latest list reactive, and exposes the task and project totals. | Work list, Summary line | packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts | changes |
| Task text formatting helper | Pure formatting that words each task's due label (overdue, minutes, hours, tomorrow with time, or weekday), its project, agent and status meta line, and the summary of tasks across projects. | Work list, Summary line | NEW | new |
| Task list sorting and grouping helper | Pure functions that hide done tasks unless they are shown, order tasks soonest first by due time, or group them by project in a stable order. | Work list | NEW | new |
| Work list view state | Holds the selected sort mode (soonest first or by project) and the show-done flag, and passes them to the sorting and grouping helper to shape the list. | Sort control, Show done toggle, Work list | NEW | new |
| Work dialog open/close controller | Owns the open state of the work in progress dialog and handles dismissal from its close control. | Close control, Work in progress dialog | NEW | new |

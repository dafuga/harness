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
| Sort controls | Top-bar group (e199) with two sibling buttons, "Soonest first" and "By project", that switch the order of the task list. Sits inside the dialog's top bar and is ordinary page content, not the dialog header. | HubWorkDialog | [View](./main-0.png) |
| Show done toggle | Top-bar span (e202) labeled "Show done" at the right end of the same top bar. Toggles whether completed tasks appear in the task list. | HubWorkDialog | [View](./main-1.png) |
| Task list | Main 640x576 content area (e203) holding 11 repeated task rows (e204, e209, e214, e219, e224, e229, e234, e239, e244, e249, e254) in a single vertical stack. Each row has a left block with a bold task title and a secondary project · owner · status line, plus a right-aligned due label. The first row (e204) is the overdue item, shown with the "overdue 20m" label; the remaining rows show relative or clock due labels such as "in 25m", "tomorrow 07:00", "Mon", "Tue", "Wed", and "Thu". Rows are grouped by repeated structure only; no day-section headers exist in the inventory. | HubWorkDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Close icon button | Icon-only action button in the dialog header, 32x32, accessible label "×", containing a 16x16 svg glyph. It has no visible text. | HubWorkDialog | new | — | [View](./shared-0.png) |
| Sort option button | Text button used for sorting the task list. The approved design shows two of them, "Soonest first" (104x24) and "By project" (88x24), placed together in a 200x32 group. Each shows text only. | Sort controls | new | — | [View](./shared-1.png) |
| Done filter toggle | Labeled control reading "Show done" at 104x32, placed in the top row beside the sort options. The approved design shows only this text label, with no separate switch or track element. | Show done toggle | new | — | [View](./shared-2.png) |
| Work item list | Container at 640x576 that holds the repeated work item rows. The approved design shows 11 rows: the first is 640x48 and the rest are 640x56. | Task list | new | — | [View](./shared-3.png) |
| Work item row | Repeated row in the work item list, one per task. Each row shows a task title line and a meta line (project · owner · status) in a text group of about 168 to 288 wide, plus a due-time text beside it. | Work item list | new | — | [View](./shared-4.png) |
| Due time badge | Short span shown in each work item row with due or status text such as "overdue 20m", "in 25m", "tomorrow 07:00", or "Mon". Widths range from 48 to 120, height 16. | Work item row | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Work-in-progress tasks store / API | Loads the signed-in account's in-progress tasks across projects, keeps the last complete list, and exposes the task and project totals. | HubWorkDialog task list, HubWorkDialog header task count | NEW | new |
| Task sort and project grouping helper | Pure functions that order tasks soonest first or group them under their project. | HubWorkDialog task list | NEW | new |
| Day-bucket grouping helper | Pure function that splits soonest-first tasks into overdue, today, tomorrow and weekday sections. | HubWorkDialog day sections | NEW | new |
| Task due and meta formatter | Pure functions that format relative and clock due labels and split each row's project, owner and status line. | HubWorkDialog task rows | NEW | new |
| Show-done and sort view state | Holds the chosen sort mode and the show-done toggle, and applies them to the task list. | HubWorkDialog sort controls, HubWorkDialog show-done toggle | NEW | new |
| Work dialog open/close controller | Opens and closes the work-in-progress dialog from its trigger and its close control. | HubWorkDialog close control | NEW | new |

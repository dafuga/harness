Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTasksPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | HubTasksPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tasks Page | The complete approved page. | — | [View](./artboard-0.png) |
| Page title | Heading reading "Tasks" at the start of the top bar. | HubTasksPage | [View](./main-0.png) |
| Scope toggle | Segmented control with Work, Personal, and Both options, each with an icon on Work and Personal. Selects the task scope shown on the board. | HubTasksPage | [View](./main-1.png) |
| Status chips | Row of summary chips in the top bar: "Laptop overloaded" (with icon), "3 need you", and "2 reminders due" (with dot and icon). | HubTasksPage | [View](./main-2.png) |
| Board summary and subtask toggle | Text line reading "11 tasks open · 11 subtasks hidden" followed by a "Show subtasks" label and its on/off switch. | HubTasksPage | [View](./main-3.png) |
| New task button | Button labeled "New task" that starts creating a task. | HubTasksPage | [View](./main-4.png) |
| Status column | Repeated column with a header showing a status label and count, followed by a stacked list of task cards. Five instances: Needs you (3), Blocked (2), In progress (3), Up next (3), and Done (12 today). | HubTasksPage | [View](./main-5.png) |
| Task card | Repeated card for a single task, showing its title, one or more context chips (status, project, queue position, or outcome), and an optional note or subsession indicator. Appears in every status column. | HubTasksPage | [View](./main-6.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Segmented control | A group of three side-by-side labeled options (Work, Personal, Both) in a 264x48 box. Work and Personal show a small icon beside their text; Both shows text only. | Scope toggle | new | — | [View](./shared-0.png) |
| Status tag | A small labeled chip or badge, about 16 to 40 px tall, showing short status or project text such as 'Laptop overloaded', '3 need you', 'Needs you', 'Waiting on login', 'Queued #1', 'Delta' or 'Atlas'. Some carry a leading icon or a small dot. | Status chips, Task card | new | — | [View](./shared-1.png) |
| Column heading | The heading row at the top of each status column. It shows a column label (for example 'Needs you', 'Blocked', 'In progress', 'Up next', 'Done') and a count text beside it, in a 192x24 row. | Status column | new | — | [View](./shared-2.png) |
| Card frame | A bordered box that wraps one task's content: its title, status tags, note or subsession line. Cards are 192 px wide and vary in height from about 72 to 168 px. | Task card | new | — | [View](./shared-3.png) |
| Task list | A vertical stack inside each status column that holds several task cards one after another, all 192 px wide. | Status column | new | — | [View](./shared-4.png) |
| Task list item | The repeated entry in a Task list: one bordered task card, built on the Card frame, appearing once per task in the column. | Task list | new | — | [View](./shared-5.png) |
| Toggle switch | A 40x24 on/off switch made of a track and an inner element that shows the on or off state. It sits beside the 'Show subtasks' label. | Board summary and subtask toggle | new | — | [View](./shared-6.png) |
| Add button | A labeled 88x40 action control with the text 'New task' that starts creating a new task. | New task button | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Tasks board store | Reactive store that holds the signed-in account's tasks with their subsessions, plus loading and error state and the Show subtasks visibility toggle. | HubTasksPage | NEW | new |
| Tasks API client | Calls the tasks endpoint to list tasks for the selected scope and to create a task, using the browser request helper. | Tasks board store, Create-task action | NEW | new |
| Browser API request helper | Sends same-origin browser requests to the hub API using the existing session cookie. | Tasks API client | packages/hub/src/utils/browserApi.ts | exists |
| Tasks API endpoint | Serves GET and POST for tasks, returning tasks with subsessions for the signed-in account and the requested scope. | Tasks API client | NEW | new |
| Work, Personal, Both scope state | Holds the selected scope and persists it, extending the personal workspace client's scope persistence to Work, Personal and Both. | Scope toggle control, Tasks board store | packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts | changes |
| Status column grouping helper | Pure helper that groups tasks into Needs you, Blocked, In progress, Up next and Done columns, orders queued items, and limits Done to today. | HubTasksPage | NEW | new |
| Board summary helper | Pure helper that computes open task count, hidden subtask count, needs-you count, reminders due and the header status chip values. | HubTasksPage | NEW | new |
| Create-task action | Mutation that submits a new task through the tasks API client and refreshes the board store on success. | New task button | NEW | new |

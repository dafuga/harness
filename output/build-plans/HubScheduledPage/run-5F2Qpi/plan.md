Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubScheduledPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubScheduledPage | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Scheduled Page | The complete approved page. | — | [View](./artboard-0.png) |
| Top bar title | Header block at the top of the page with the 'Scheduled tasks' heading and the summary line '6 upcoming · 5 routines'. | HubScheduledPage | [View](./main-0.png) |
| Top bar actions | Top-bar button group with the 'Schedule' button (with plus icon) that opens the create-schedule flow and the icon-only 'Close' button. | HubScheduledPage | [View](./main-1.png) |
| Filter tabs | Row of four filter tab buttons (All, Routines, One-off, Paused), each showing a label and a count badge. One tab is selected at a time. | HubScheduledPage | [View](./main-2.png) |
| Day sections | Repeated day groups, each with an uppercase day heading (TODAY, TOMORROW, MON 23 NOV, TUE 1 DEC) followed by its list of schedule rows. | HubScheduledPage | [View](./main-3.png) |
| Schedule rows | Repeated clickable task rows inside each day section. Each row shows the start time, the task name, the owning computer line, and a recurrence label (Daily, Every day, Weekly, One-off, or Paused) with an optional repeat icon. | HubScheduledPage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Day heading | Section heading (h3) that labels each day group with uppercase text: TODAY, TOMORROW, MON 23 NOV, TUE 1 DEC. Sits above that day's list of schedule items. | Day sections | new | — | [View](./shared-0.png) |
| Schedule list | Container that stacks the schedule task cards for one day group. In TODAY it holds one item; in TOMORROW, MON 23 NOV, and TUE 1 DEC it holds one or two items. | Day sections | new | — | [View](./shared-1.png) |
| Schedule task card | Repeated clickable row (link) for one scheduled task. Shows a time at the left, a task title with a subtitle line (owner or host, such as 'Tracker keeper · the box'), and a trailing frequency chip or status badge. | Schedule list | new | — | [View](./shared-2.png) |
| Card frame | Bordered box that surrounds a single schedule item's content. Each schedule task card is built on this frame. | Schedule task card | new | — | [View](./shared-3.png) |
| Frequency chip | Small tag (72–104px wide, 24px tall) showing a recurrence label such as Daily, Every day, One-off, or Weekly. Some chips include a 16px leading icon; the One-off chip shows text only. | Schedule task card | new | — | [View](./shared-4.png) |
| Status badge | Small badge (88px wide, 24px tall) showing the Paused state, with a 16px leading icon and the text 'Paused'. | Schedule task card | new | — | [View](./shared-5.png) |
| Filter option button | Button (64–104px wide, 32px tall) with a text label and a trailing count. Four are shown: All, Routines, One-off, and Paused. | Filter tabs | new | — | [View](./shared-6.png) |
| Count badge | Small numeric label (8px wide, 16px tall) inside a filter option button, showing the item count for that option: 6, 5, 1, and 1. | Filter option button | new | — | [View](./shared-7.png) |
| Labeled icon button | Button (128x40) with a 16x16 icon at the start and the visible text 'Schedule'. It sits in the top bar actions. | Top bar actions | new | — | [View](./shared-8.png) |
| Icon-only close button | Square 40x40 button with no visible text, showing a 16x16 icon. Its accessible label is 'Close'. It sits in the top bar actions. | Top bar actions | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Scheduled tasks store / API | Loads the upcoming routines and one-off tasks for the signed-in workspace and holds the snapshot, loading state and errors for the page. | Header count line, Filter tabs, Day sections, Schedule rows | NEW | new |
| Browser request helpers | Sends the scheduled tasks list and create requests to the hub API using the existing same-origin session cookie. | Scheduled tasks store / API, Create-schedule action | packages/hub/src/routes/browserApi.ts | exists |
| Page API context | Retrieves the page-scoped API service from Svelte context so the page store and actions share one client. | Scheduled tasks store / API, Create-schedule action | packages/hub/src/routes/browserContext.ts | exists |
| Day grouping and ordering helper | Pure helper that sorts tasks by time and groups them under day headings (today, tomorrow, then dated days), dropping empty days. | Day sections | NEW | new |
| Filter state and counts | Holds the selected filter (All, Routines, One-off, Paused), applies it to the task list and computes the count shown on each tab. | Filter tabs, Day sections, Header count line | NEW | new |
| Schedule row formatting helper | Formats each row's start time, recurrence label (Daily, Every day, Weekly, One-off, Paused) and owning computer line. | Schedule rows | NEW | new |
| Create-schedule action | Submits a new scheduled task through the API and refreshes the list when it succeeds. | Schedule button | NEW | new |
| Schedule dialog open/close controller | Tracks whether the create-schedule dialog and the page are open and handles the Schedule and Close actions. | Schedule button, Close button | NEW | new |

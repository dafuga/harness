Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubScheduledDialog | reuse | HubHomePage/Sidebar | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubScheduledDialog | new | — | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubScheduledDialog | new | — | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Scheduled Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Filter chips | Top row of four toggle buttons for filtering the list: All (6), Routines (5), One-off (1), and Paused (1). Each chip shows its label and a count. Sits in the 520x72 bar directly under the dialog header. | HubScheduledDialog | [View](./main-0.png) |
| Day groups | Stacked list of four day sections under the chips, each with an uppercase heading and a list of scheduled task buttons. Each button shows a time, the task title, a subtitle line, and a recurrence label with an icon. The groups are: TODAY (Nightly tracker backup at 23:00, Daily), TOMORROW (Morning brief for Daniel at 07:30, Every day; Nudge production call test at 09:00, One-off), MON 23 NOV (Dependency update sweep at 10:00, Weekly; Weekly cost report at 12:00, Weekly), and TUE 1 DEC (Rotate service tokens reminder at 09:00, Paused). | HubScheduledDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Schedule button | Button with the visible text "Schedule" in the dialog header, about 104x32. It is the only text-labeled action in that header. | HubScheduledDialog | new | — | [View](./shared-0.png) |
| Close icon button | Icon-only button with the accessible label "Close" that wraps a 16x16 svg glyph, about 32x32, in the dialog header. | HubScheduledDialog | new | — | [View](./shared-1.png) |
| Filter chip | Button chip showing a text label followed by a count span: All (6), Routines (5), One-off (1), Paused (1). Sized from about 72x32 to 112x32. | Filter chips | new | — | [View](./shared-2.png) |
| Section heading | h3 heading that names a day group: TODAY, TOMORROW, MON 23 NOV, TUE 1 DEC. About 472x16. | Day groups | new | — | [View](./shared-3.png) |
| Task list | Unordered list (ul) of scheduled task items inside one day group. Shown with one item (472x64) for TODAY and two items (472x128) for the other days. | Day groups | new | — | [View](./shared-4.png) |
| Task list row | List item (li) that holds one scheduled task card. Each item is about 472x64. | Task list | new | — | [View](./shared-5.png) |
| Card frame | Box element that wraps the content of one scheduled task as a single button, sized 472x64. It is the generic container that the task card is built from. | Scheduled task card | new | — | [View](./shared-6.png) |
| Scheduled task card | Specific card built from the card frame. It shows a time (for example 23:00), a title (for example Nightly tracker backup), a subtitle (for example Tracker keeper · the box), and either a frequency tag or a paused status badge. | Task list row | new | — | [View](./shared-7.png) |
| Frequency tag | Small span with a 16x16 icon and a text label such as Daily, Every day, Weekly, or One-off. Sized from about 48x16 to 80x16 for the text. | Scheduled task card | new | — | [View](./shared-8.png) |
| Paused status badge | Span with a 16x16 icon and the text "Paused", about 88x24. It marks a scheduled task that is paused. | Scheduled task card | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Scheduled tasks store | Shared reactive reading of Hub Home that supplies the scheduled tasks snapshot and live updates to the dialog. | HubScheduledDialog, Day groups, Filter chips | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Scheduled tasks API client | Reads the authenticated Hub Home projection that carries the account's routines, one-off tasks and paused tasks. | Scheduled tasks store | packages/hub/src/components/projects-sessions/hubHomeClient.ts | exists |
| Scheduled task payload schema | Zod schema for scheduled task entries in the Hub Home payload, covering time, recurrence label, paused state and subtitle. | Scheduled tasks API client | packages/hub/src/routes/api/hub-home/homePayload.ts | changes |
| Day-grouping helper | Pure helper that sorts scheduled tasks by time and groups them under Today, Tomorrow and calendar-date headings. | Day groups, Scheduled tasks store | packages/hub/src/components/projects-sessions/builtRemindersView.ts | changes |
| Schedule filter helper | Pure helper that filters tasks by All, Routines, One-off or Paused and computes the count shown on each filter chip. | Filter chips, Day groups | NEW | new |
| Filter state controller | Holds the currently selected filter chip and resets it when the dialog reopens. | Filter chips, HubScheduledDialog | NEW | new |
| Create-schedule action | Starts creating a new scheduled task from the Schedule button and refreshes the store on success. | Schedule button, Scheduled tasks store | NEW | new |
| Dialog open/close controller | Owns the open state of the scheduled tasks dialog and the Close action that dismisses it. | HubScheduledDialog, Close button | NEW | new |

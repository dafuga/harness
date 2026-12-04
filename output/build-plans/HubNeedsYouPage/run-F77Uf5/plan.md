Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Needs You Page | The complete approved page. | — | [View](./artboard-0.png) |
| Overview strip | Row of summary tiles at the top of the page: sessions running with the Claude and Codex split, and needs-you count with the oldest waiting time. | HubNeedsYouPage | [View](./main-0.png) |
| Computers summary | Card listing the computers (Primary Mac, MacBook 2, Box) with each one's status, session count, and load or last-seen time. | HubNeedsYouPage | [View](./main-1.png) |
| Quota summary | Card showing remaining Claude 5-hour and Codex weekly quota as percentages, with reset times. | HubNeedsYouPage | [View](./main-2.png) |
| Live status line | Freshness text below the main content reading 'Live · updated 12 seconds ago' with a live indicator dot. | HubNeedsYouPage | [View](./main-3.png) |
| Board toolbar | Row above the board with the project and open-task summary, the task search field, and the New task button. | HubNeedsYouPage | [View](./main-4.png) |
| Board lanes | Column header row for the To do, In progress, Blocked, and Done lanes, each with a task count; the Blocked lane also shows a needs-you count. | HubNeedsYouPage | [View](./main-5.png) |
| Project sections | Three stacked project groups (Harness, Notes app, Shop site). Each has a header with open-task and needs-you counts, followed by its task cards with status, session, computer, and waiting or PR details. | HubNeedsYouPage | [View](./main-6.png) |
| Agents status button | Floating bar at the bottom showing three agent avatars (HC, NC, ST) and the prompt '3 have questions'. | HubNeedsYouPage | [View](./main-7.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Generic bordered or filled box that wraps grouped content. It forms the Computers summary and Quota summary boxes and is the base of the stat tiles, computer cards, quota cards and project header cards. | Computers summary, Quota summary, Stat tile, Computer card, Quota card, Project header card | new | — | [View](./shared-0.png) |
| Stat tile | Button-sized card, about 192 by 112, with a small label such as Sessions running or Needs you, a large number such as 7 or 3, and a caption such as 4 Claude · 3 Codex or Oldest waiting 2h 14m. Built from the card frame. | Overview strip | new | — | [View](./shared-1.png) |
| Label value pair | Label text shown together with a value text, such as Sessions running with 7 in a stat tile, and the 64% or 22% value with its left · resets caption in a quota card. | Stat tile, Quota card | new | — | [View](./shared-2.png) |
| Computer card | Card of about 176 by 56 for one computer. Shows the computer name (Primary Mac, MacBook 2, Box), a status badge, a usage meter, and a caption such as 4 sessions · 62% load. Built from the card frame. | Computers summary | new | — | [View](./shared-3.png) |
| Quota card | Card of about 152 by 56 for one quota window. Shows a service and window label (Claude with 5 hour, Codex with weekly), a usage meter, a percentage value and a left · resets caption. Built from the card frame. | Quota summary | new | — | [View](./shared-4.png) |
| Usage meter | Thin bar about 8px tall with a fill inside a track, spanning the full width of a computer card or quota card. The count or caption beside it is separate text and not part of the meter. | Computer card, Quota card | new | — | [View](./shared-5.png) |
| Status badge | Small pill about 24px tall with short status text such as Healthy, Offline, High load, Merged, Waiting on App Store review or Waiting on: Offline drafts sync. Some show a small status dot before the text. | Computer card, Task row | new | — | [View](./shared-6.png) |
| Search field | Text input style box, about 224 by 40, showing the text Search tasks with a search icon. Sits in the board toolbar. | Board toolbar | new | — | [View](./shared-7.png) |
| New task button | Button about 104 by 40 labeled New task, shown in the board toolbar. | Board toolbar | new | — | [View](./shared-8.png) |
| Lane heading | Heading about 288 wide for each board lane, reading To do, In progress, Blocked or Done, with a small status dot and a count. Blocked adds an attention badge and Done adds a tag chip reading 14 this week. | Board lanes | new | — | [View](./shared-9.png) |
| Project header card | Card of about 152 by 88 at the top of each project block. Shows the project name (Harness, Notes app, Shop site), an open-task count such as 8 open, and an attention badge such as 1 needs you. Built from the card frame. | Project sections | new | — | [View](./shared-10.png) |
| Task list | Unordered list of task rows, placed under a project header card. Each project block holds several of these lists. | Project sections | new | — | [View](./shared-11.png) |
| Task row | Button-style row about 288 wide and 72 to 112 tall for one task. Shows the task title, a time or queue text such as Queued #1, ETA 19:40, since Thu or 16:05, tag chips, a status badge or attention badge, and for waiting questions an Answer action after the question text. Repeated inside each task list. | Task list | new | — | [View](./shared-12.png) |
| Attention badge | Pill about 24px tall with a 16px leading icon and text such as Needs you, 3 need you or 1 needs you. Appears in lane headings, project header cards and task rows. | Lane heading, Project header card, Task row | new | — | [View](./shared-13.png) |
| Tag chip | Neutral pill about 24px tall naming a model or machine, such as Sol 6.2, Opus 5.5, Fable 5.2, Terra 6.1, Sonnet 5.5, MacBook 2 or Primary Mac. Also shows the 14 this week count in the Done heading. | Task row, Lane heading | new | — | [View](./shared-14.png) |
| Answer action | Small action about 72 by 32 labeled Answer, shown in waiting task rows after the question text such as Which layout should it open with? | Task row | new | — | [View](./shared-15.png) |
| Agent summary button | Button about 344 by 48 labeled Agents. Shows a group of three 32px initials avatars (HC, NC, ST) and a caption 3 have questions with an icon. | Agents status button | new | — | [View](./shared-16.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub Home reading store | Starts and refreshes the signed-in Hub Home reading and keeps the last complete snapshot that feeds the overview, computers, quota, and project sections. | Overview strip, Computers summary, Quota summary, Project sections, Board lanes | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Hub Home API client | Reads the authenticated Hub Home projection and exposes its snapshot only when the account is granted access. | Hub Home reading store | packages/hub/src/components/projects-sessions/hubHomeClient.ts | exists |
| Live snapshot context | Shares one Hub Home reading, its snapshot cache, and live update status across the page, including the live freshness line. | Live status line, Hub Home reading store | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Lane and project grouping helper | Groups asks into To do, In progress, Blocked, and Done lanes and by project, and computes lane counts, running and waiting totals, and the oldest waiting ask. | Board lanes, Project sections, Overview strip | NEW | new |
| Task search filter state | Holds the search query and filters visible task cards across lanes and project sections. | Search tasks field, Board lanes, Project sections | NEW | new |
| Ask open navigation | Takes a clicked task or notification to its ask's session chat, or to the needs-you list. | Task cards, Answer actions, Needs you overview | packages/hub/src/components/projects-sessions/followNeedsLink.svelte.ts | exists |
| Ask canvas reader | Opens a current ask's document or pinned design canvas for the inline design canvas preview. | Design canvas preview card | packages/hub/src/components/projects-sessions/hubHomeReads.ts | exists |
| Create task action | Handles the New task mutation and refreshes the board after a task is created. | New task button | NEW | new |
| Duration and quota formatting helper | Pure formatting for waiting durations, load percentages, quota remaining and reset times, and last-seen times. | Overview strip, Computers summary, Quota summary, Task cards | NEW | new |

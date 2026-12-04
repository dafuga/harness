Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubHomePage | reuse | HubScheduledDialog/Sidebar | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | HubHomePage | new | — | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Home Page | The complete approved page. | — | [View](./artboard-0.png) |
| Top bar status chips | Top bar of the main column with the Home title and four status chips: Laptop overloaded, 3 need you, 2 reminders due, and 1 login needed. Each chip has a small icon and a text label. | HubHomePage | [View](./main-0.png) |
| Summary tiles | Single row of six summary tiles. Needs you shows 3 with oldest waiting 40 min. Blocked shows 4 with 2 waiting on you. In progress shows 7 with 5 projects. Running sessions shows 9 on 3 computers. Computers shows 3 with 1 overloaded. Quota shows 95% with resets at 21:00. Blocked and In progress tiles include a small status icon and pill label. | HubHomePage | [View](./main-1.png) |
| Work lists | Two-by-two grid of four list panels. Needs you has 3 open asks, Blocked has 4 open tasks, Reminders due has 2 open reminders, and Computers has 3 open computers. Each panel has a title row with a count and an Open label, followed by repeated rows. Ask and blocked rows show a title, a detail line, and a status label on the right. Reminder rows show a title, a work or project detail line, and a Due now label. Computer rows show a name, a session detail line, and a status label. Rows are clickable. | HubHomePage | [View](./main-2.png) |
| Page note | Full-width footnote line at the bottom of the content area with an info icon and the text: Home is the dashboard: each tile opens its page. The board now lives on Tasks, reminders on Reminders and agents on Agents. | HubHomePage | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Bounded box that wraps a group of content and gives it a visible boundary (a border or filled background). Used as the outer shell for each summary tile and each work group panel. | Stat card, Item list | new | — | [View](./shared-0.png) |
| Stat card | Summary tile built on the Card frame, about 184x112. It holds a status dot label at the top (Blocked, In progress, Computers, where present), a label and value pair, and a caption line. The Quota tile shows the label Quota, the value 95%, and the caption Resets 21:00. | Summary tiles | new | — | [View](./shared-1.png) |
| Label value pair | Label text stacked above a larger value line, such as Needs you over 3, Oldest waiting 40 min as its caption, Running sessions over 9, and Quota over 95%. The caption beneath it is separate text. | Stat card | new | — | [View](./shared-2.png) |
| Status dot label | Small row with an 8x8 dot followed by one status word, shown at the top of a stat card: Blocked, In progress, or Computers. | Stat card | new | — | [View](./shared-3.png) |
| Status chip | Pill-shaped chip about 32px tall in the top bar with a leading icon or dot and a short text label, such as Laptop overloaded, 3 need you, 2 reminders due, and 1 login needed. | Top bar status chips | new | — | [View](./shared-4.png) |
| Item list | Bounded group box about 568 wide that holds a group heading strip (about 40px tall) above a stack of item rows. Four instances appear: Needs you, Blocked, Reminders due, and Computers. | Work lists | new | — | [View](./shared-5.png) |
| Group heading | Strip at the top of an item list, about 40px tall, showing a group name with its count (Needs you 3, Blocked 4, Reminders due 2, Computers 3) and a text action beside it. | Item list | new | — | [View](./shared-6.png) |
| Item row | Repeated row inside an item list, about 64px tall. It shows a title line and a meta line of text, plus one status badge (for example Approve the Atlas release candidate with Atlas · asked 40 min ago and Needs you). | Item list | new | — | [View](./shared-7.png) |
| Status badge | Small text-only pill about 24px tall, with no icon, reading Needs you, Blocked, Due now, Overloaded, or Fine. | Item row | new | — | [View](./shared-8.png) |
| Text action | Text-only control with no icon, reading Open Tasks, Open Reminders, or Open Computers, placed in a group heading strip. | Group heading | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub Home snapshot reading store | Starts and refreshes the signed-in Hub Home reading and keeps the last complete snapshot for the page. | Home page header status chips, Home summary tiles, Needs you and Blocked lists, Reminders due list, Computers and quota tiles | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Hub Home shared source context | Provides and retrieves the reactive Svelte context that shares one Hub Home reading and snapshot across the page. | Home page content sections | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Hub Home read API client | Calls the Hub Home and linked computers read endpoints and discards responses that are no longer current. | Hub Home snapshot reading store, Computers tile and overloaded computer status | packages/hub/src/components/projects-sessions/hubHomeReads.ts | exists |
| Hub Home payload schema | Zod schemas that validate the published Hub Home snapshot of agents, open asks, reminders, plans and runs before the page reads it. | Hub Home read API client, Home summary helper, Needs-you grouping helper | packages/hub/src/routes/api/hub-home/homePayload.ts | exists |
| Home summary helper | Pure helper that derives the header status counts and the summary tile values (needs you, blocked, in progress, running sessions, computers, quota) from the snapshot. | Home page header status chips, Home summary tiles | NEW | new |
| Needs-you grouping helper | Pure helper that groups open asks into Needs you and Blocked, orders them by how long they have waited, and filters reminders that are due now. | Needs you and Blocked lists, Reminders due list | NEW | new |
| Needs-you row navigation | Takes a clicked needs-you row to its ask's session chat or to the needs-you list. | Needs you and Blocked lists, Reminders due list | packages/hub/src/components/projects-sessions/followNeedsLink.svelte.ts | exists |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tasks Page | The complete approved page. | — | [View](./artboard-0.png) |
| Overview counts | Strip of two stat buttons near the top: Sessions running (7, with 4 Claude and 3 Codex) and Needs you (3, with oldest waiting 2h 14m). | HubTasksPage | [View](./main-0.png) |
| Computers panel | Panel titled Computers listing three linked machines: Primary Mac (Healthy, 4 sessions, 62% load), MacBook 2 (High load, 3 sessions, 91% load), and Box (Offline, last seen 16:40). | HubTasksPage | [View](./main-1.png) |
| Quota panel | Panel titled Quota showing remaining usage per provider: Claude 5 hour window (64% left, resets 21:10) and Codex weekly window (22% left, resets Mon). | HubTasksPage | [View](./main-2.png) |
| Project filter chips | Row of project filter buttons: All projects (17), Harness (8), Notes app (5), and Shop site (4). Each chip shows its task count. | HubTasksPage | [View](./main-3.png) |
| Task search | Search field with the placeholder text Search tasks and a search icon, placed in the filter row. | HubTasksPage | [View](./main-4.png) |
| New task button | Primary button labeled New task in the filter row, used to start a new task. | HubTasksPage | [View](./main-5.png) |
| Task board columns | Four side-by-side task columns with headings and counts: To do (7), In progress (5), Blocked (5), and Done (14 this week). Each column holds task cards with project, status, and metadata. Blocked cards show waiting durations and Answer buttons. Done cards show merged PR labels. | HubTasksPage | [View](./main-6.png) |
| Show more controls | Buttons at the bottom of columns that reveal more cards: Show 3 more in To do and Show 9 more from this week in Done. | HubTasksPage | [View](./main-7.png) |
| Live status line | Status text at the bottom of the page reading Live · updated 12 seconds ago, with a small live indicator dot. | HubTasksPage | [View](./main-8.png) |
| Agents dock | Floating dock at the bottom of the page labeled Agents, with three avatar initials (HC, NC, ST), a 3 have questions badge, and a chevron to open the question list. | HubTasksPage | [View](./main-9.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Bordered or filled box that groups related content. Shown as the outer box around the two count tiles, the Computers entries, and the Quota entries. | Count tile, Computers card, Quota card | new | — | [View](./shared-0.png) |
| Count tile | Button-role card in the Overview row. Shows a label line (for example Sessions running or Needs you), a count value (7 or 3), and a caption line below (4 Claude · 3 Codex, or Oldest waiting 2h 14m). | Overview counts | new | — | [View](./shared-1.png) |
| Computers card | Card built on the card frame. Holds the Computers heading and two device entries. Each entry shows a device name (Primary Mac, MacBook 2), a status tag (Healthy, High load), a usage meter, and a session line with a load percentage. | Computers panel | new | — | [View](./shared-2.png) |
| Quota card | Card built on the card frame. Holds the Quota heading and two quota entries, one for Claude (5 hour window) and one for Codex (weekly). Each entry shows a provider and window label, a usage meter, a left-with-reset caption, and a percentage value. | Quota panel | new | — | [View](./shared-3.png) |
| Section heading | Heading text at the top of a panel or column. Shown as the Computers and Quota panel titles and as the four task column headings (To do, In progress, Blocked, Done). Some headings have a count beside the title. | Computers panel, Quota panel, Task board columns | new | — | [View](./shared-4.png) |
| Label value pair | A short text label paired with a value text, such as a count or a percentage. Shown as the label and count inside each count tile and as the provider label and percentage in each quota entry. | Count tile, Quota card | new | — | [View](./shared-5.png) |
| Tag chip | Short labeled item with a fixed height of about 24px. Carries a status word (Healthy, High load, Offline, Needs you, Merged) or an identifier (Primary Mac, MacBook 2, Sol 6.2, Queued #1, PR #452, 3 need you). | Computers panel, Task item | new | — | [View](./shared-6.png) |
| Usage meter | Thin bar with a track and a fill element inside it. Shown beneath each device load line and beside each quota entry. The percentage or load text next to it is separate text and is not part of the meter. | Computers card, Quota card | new | — | [View](./shared-7.png) |
| Filter pill | Button labeled with a project name (All projects, Harness, Notes app, Shop site) with a count shown beside the name. Lets the user filter the task board by project. | Project filter chips | new | — | [View](./shared-8.png) |
| Search input | Search field showing the Search tasks text and a 16px icon inside a box about 40px tall. Sits on the search row. | Task search | new | — | [View](./shared-9.png) |
| Add button | Button labeled New task at the right edge of the toolbar row. Starts a new task. | New task button | new | — | [View](./shared-10.png) |
| Show more button | Full-width button under a task list labeled Show 3 more (To do) or Show 9 more from this week (Done). Reveals more task items in its column. | Show more controls, Task board columns | new | — | [View](./shared-11.png) |
| Task list | Unordered list of task items inside each board column. Each column holds one list of stacked task items. | Task board columns | new | — | [View](./shared-12.png) |
| Task item | Repeated list row. Full-width button inside a list item. Shows a top line with a project name and a time or status text, a title line (for example Show the design canvas on iPhone), and a bottom line of tags such as a model name or device name. Some items also show a Needs you status tag and an answer action. Heights vary across items. | Task list | new | — | [View](./shared-13.png) |
| Agent launcher button | Full-width button labeled Agents, 3 have questions. Shows the Agents text, a group of three initials avatars, a 3 have questions text, and a 16px trailing icon. | Agents dock | new | — | [View](./shared-14.png) |
| Initials avatar | 32px square avatar showing two-letter initials (HC, NC, ST). Three of them form a group inside the agent launcher button. | Agent launcher button | new | — | [View](./shared-15.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub Home live reading | Starts and refreshes the signed-in Hub Home reading, keeps the last complete snapshot, and drives the live updated-ago status. | Overview counts strip, Live status line, Agents dock question count | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Hub Home snapshot client | Reads the authenticated Hub Home projection and exposes sessions running, needs-you asks, quota and computer data only when the account has access. | Overview counts strip, Quota panel, Computers panel | packages/hub/src/components/projects-sessions/hubHomeClient.ts | exists |
| Hub Home shared context | Provides and retrieves the reactive Svelte context that shares one Hub Home reading and snapshot cache across the page's panels. | Overview counts strip, Computers panel, Task board columns, Agents dock | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Linked computers reads | Reads the linked computers and their load, health and last-seen state for the computers panel. | Computers panel | packages/hub/src/components/projects-sessions/hubHomeReads.ts | exists |
| Needs-you navigation | Takes a clicked needs-you ask to its session chat, or to the needs-you list when opened from the dock. | Blocked column Answer buttons, Agents dock question list | packages/hub/src/components/projects-sessions/followNeedsLink.svelte.ts | exists |
| Status line wording | Words the live-update line, the waiting and since durations on task cards, and the last-seen text for computers. | Live status line, Blocked column cards, Computers panel | packages/hub/src/components/projects-sessions/hubHomeNotificationText.ts | exists |
| Task board grouping and filter helper | Pure helper that groups tasks into To do, In progress, Blocked and Done, applies the project chip and search filters, computes column and project counts, and limits visible cards per column. | Task board columns, Project filter chips, Search field, Show more controls | NEW | new |
| Tasks board store and API | Reactive client for the personal workspace task endpoint that loads task cards and persists the selected project scope. | Task board columns, Project filter chips, Search field | packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts | changes |
| Create task action | Mutation action that creates a new task from the New task button and adds it to the To do column. | New task button | NEW | new |

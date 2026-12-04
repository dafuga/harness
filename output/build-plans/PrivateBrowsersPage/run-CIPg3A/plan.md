Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | PrivateBrowsersPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | PrivateBrowsersPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Private Browsers Page | The complete approved page. | — | [View](./artboard-0.png) |
| Page title | Level-one heading "Private browsers" at the top of the main content area. | PrivateBrowsersPage | [View](./main-0.png) |
| Running browsers list | Section titled "Running browsers" that holds three repeated session rows. Each row shows the site or page being viewed, the computer name, a task or session label with its title, a live or idle state badge, and the start time. Rows: "openai.com - Sign in" on daniel-primary-mbp (Task: Rotate OpenAI key, live, started 23:41); "github.com/settings/tokens" on harbor-mbp-2 (Session for: Harness UI Work, idle 6 min, started 23:12); "staging.buildflexity.com/admin" on daniel-primary-mbp (Task: BuildFlexity staging deploy, live, started 22:58). | PrivateBrowsersPage | [View](./main-1.png) |
| Open viewer button | Reusable button labeled "Open viewer" with a leading icon, placed at the end of each running browser row. Opens the viewer for that row's session. | PrivateBrowsersPage | [View](./main-2.png) |
| Running count summary | Summary line below the running browsers list reading "3 running · hidden on their Macs". | PrivateBrowsersPage | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Box around one browser session's content, shown as an article container at roughly 1152x72. Three frames appear in the running browsers list, one per session. | Session card | new | — | [View](./shared-0.png) |
| Session card | Specific card built from the card frame, one per running browser: openai.com sign-in, github.com/settings/tokens, and staging.buildflexity.com/admin. Shows the session's source or host link, a label value pair for the task or session, a label value pair for the start time, a status badge, and an Open viewer button. | Browser session list | new | — | [View](./shared-1.png) |
| Browser session list | List of running browser sessions inside the running browsers section. Its repeated row is the session card, and three rows are visible. | Running browsers list | new | — | [View](./shared-2.png) |
| Label value pair | Small label text ('Task', 'Session for', 'Started') shown with its value text ('Rotate OpenAI key', 'Harness UI Work', 'BuildFlexity staging deploy', '23:41', '23:12', '22:58'). | Session card | new | — | [View](./shared-3.png) |
| Status badge | Small pill holding a dot and status text: 'live' on the two running sessions and 'idle 6 min' on the idle session. | Session card | new | — | [View](./shared-4.png) |
| Labeled icon button | Button with the text 'Open viewer' and a 16x16 icon at roughly 128x32. One appears at the bottom of each session card, three in total. | Open viewer button | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Running browsers read source | Reads the running private-browser sessions on the signed-in account's linked computers, so the page can list each session with its computer, task, start time and live or idle state. | PrivateBrowsersPage | packages/hub/src/components/projects-sessions/hubHomeReads.ts | changes |
| Hub Home reading controller | Starts and refreshes the signed-in reading that feeds the page, keeps the last complete snapshot while a refresh runs, and stops reads when the page is left. | PrivateBrowsersPage | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Hub Home shared source | Provides and retrieves the shared reactive reading and snapshot cache so the running browser list updates live as session states change. | PrivateBrowsersPage | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Signed-in access gate | Exposes the Hub Home snapshot to the page only when the signed-in account is granted access, and otherwise shows no browser data. | PrivateBrowsersPage | packages/hub/src/components/projects-sessions/hubHomeClient.ts | exists |
| Running browser formatting helper | Pure helper that groups running sessions by state, derives the live or idle label and idle duration, formats start times, and produces the running count summary. | PrivateBrowsersPage | NEW | new |
| Open viewer action | Opens the viewer for a chosen running browser session from its row control. | PrivateBrowsersPage | NEW | new |

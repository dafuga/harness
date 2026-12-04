Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubAgentsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | HubAgentsPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Agents Page | The complete approved page. | — | [View](./artboard-0.png) |
| Header title and attention pills | Top bar of the page showing the Agents title (h1) and three attention pills: Laptop overloaded, 3 need you, 2 reminders due, and 1 login needed. Each pill has a small icon or status dot. Source data comes from the shared Hub Home reading and the attention summary helper. | HubAgentsPage | [View](./main-0.png) |
| Roster toolbar | Row above the agent cards with the summary line (6 · 1 needs you · 3 working) on the left and the Add agent button on the right. The Add agent button starts the add-agent flow and refreshes the roster when it completes. | HubAgentsPage | [View](./main-1.png) |
| Agent cards | Vertical list of six repeated agent cards, ordered Chief of Staff first, then agents that need you, working, idle, and offline. Each card shows an avatar with initials, the agent name, a status label (Chief of Staff, Needs you, Working, Idle, Offline, or Research), a one-line detail (such as the watched session count, the asked question, the current task, last active time, or laptop state), and a full-width Open chat button. Open chat opens the chat dock in the bottom-right corner for that agent. | HubAgentsPage | [View](./main-2.png) |
| Roster ordering note | Single line of helper text under the agent cards explaining the card order and what the Open chat and Add agent actions do. | HubAgentsPage | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Large page heading (h1) with the text 'Agents' at the start of the main content header. Shows heading text only. | Header title and attention pills | new | — | [View](./shared-0.png) |
| Status badge | Small label with short text that shows a status or attention count, such as 'Laptop overloaded', '3 need you', '2 reminders due', '1 login needed', 'Working', 'Needs you', 'Idle', or 'Offline'. Some variants show a leading icon or a small dot before the text. | Header title and attention pills, Agent status card | new | — | [View](./shared-1.png) |
| Add agent button | Button labeled 'Add agent' in the roster toolbar, shown beside the roster count caption. | Roster toolbar | new | — | [View](./shared-2.png) |
| Card frame | Box that wraps the content of a single agent entry, holding its avatar, name, status, caption, and action button. | Agent status card | new | — | [View](./shared-3.png) |
| Agent status card | Single agent entry built on the card frame. Shows a two-letter monogram avatar, the agent name, a status badge, a caption line (such as 'Watching 9 sessions · Studio Mac' or 'Asked: approve the release candidate?'), and an Open chat button. | Agent roster list | new | — | [View](./shared-4.png) |
| Agent roster list | List container that holds the repeated agent status cards in the roster section, ordered with Chief of Staff first. | Agent cards | new | — | [View](./shared-5.png) |
| Open chat button | Button labeled 'Open chat' inside each agent status card. | Agent status card | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Agents roster API endpoint | Serves the signed-in account's agent list for the Agents page, including each agent's status and session summary. | HubAgentsPage data load, Agents roster section | packages/hub/src/routes/api/hub-home/agents/+server.ts | exists |
| Hub Home projection client | Reads the authenticated Hub Home projection and exposes the agent data only when the account is granted access. | Hub Home reading, HubAgentsPage data load | packages/hub/src/components/projects-sessions/hubHomeClient.ts | exists |
| Hub Home reading | Starts and refreshes the signed-in Hub Home reading and keeps its last complete snapshot so the page stays populated while updates arrive. | Shared Hub Home source, HubAgentsPage | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Shared Hub Home source | Provides and retrieves the reactive Svelte context that shares one Hub Home reading, snapshot cache, and live updates across the page sections. | HubAgentsPage, Agents roster section, Header attention pills | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Agent grouping and attention summary helper | Orders agents as Chief of Staff first, then agents that need you, working, idle, and offline, and derives the header attention counts and the summary line from the agent list. | Agents roster section, Header attention pills, Summary line | NEW | new |
| Add agent action | Starts the flow to create a new agent from the page header and refreshes the roster when it completes. | Add agent button | NEW | new |
| Open agent chat action and chat store | Opens the chat dock in the bottom-right corner for the chosen agent and keeps the open chat target in the home chat store. | Open chat button, Agent card | packages/hub/src/routes/api/hub-home/homeChatStore.ts | changes |

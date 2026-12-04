Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubAgentsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | HubAgentsPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared PageHeader title variant displaying Agents. | HubAgentsPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./shared-0.png) |
| Alert top bar | TopBar | Drop the legacy layout. Retain the heading and chips as PageHeader and page content. | — | drop | — | [View](./main-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Agents Page | The complete approved page. | — | [View](./artboard-0.png) |
| Attention status chips | Page content displaying Laptop overloaded, 3 need you, 2 reminders due, and 1 login needed in order, each using the shared StatusChip. | HubAgentsPage | [View](./main-status-chips.png) |
| Roster toolbar | Row above the agent list with the summary line '6 · 1 needs you · 3 working' on the left and an Add agent button on the right. | HubAgentsPage | [View](./main-1.png) |
| Agent cards list | Repeated group of six agent cards, in order: Chief of Staff (Working, watching 9 sessions on Studio Mac), Atlas (Needs you, asking to approve the release candidate), Birch (Working, writing the onboarding on Laptop), Cedar (Working, fixing the sync error on Server), Delta (Idle, last active 2 h ago), and Research (Offline, laptop is asleep). Each card shows an initials avatar, the agent name, a status label, an activity line, and a full-width Open chat button. | HubAgentsPage | [View](./main-2.png) |
| Roster footnote | The approved desktop supporting note below the cards, with a left border, 9px left padding, 12px normal type, 16px line height and muted text from the design. Take the complete note as one prop and follow the phone artboard, which omits this desktop note. | HubAgentsPage | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Status chip | Extend the existing shared StatusChip with the opt-in 34px Alerts variant and four semantic states. Preserve the About text-only default and its tests. | Attention status chips | adapt | HubAboutPage/StatusChip | [View](./shared-1.png) |
| Status badge | Compact text label showing an agent's state inside its card, such as "Working", "Needs you", "Idle", or "Offline". | Agent card | new | — | [View](./shared-2.png) |
| Card frame | Rectangular box that wraps a group of agent content and separates it from the page background. | Agent card | new | — | [View](./shared-3.png) |
| Agent card | Specific card built on the card frame for one agent. It shows a two-letter avatar, the agent name with a status badge, a meta line (such as the session watch or last-active text or an "Asked:" question), and a full-width Open chat button. | Agent cards list | new | — | [View](./shared-4.png) |
| Agent avatar | Circular 36px initials badge with a 1px ring and centered 12px semibold letters. Take initials and status appearance as typed props. The approved Chief of Staff example uses the teal success soft surface, success-line ring and success ink, distinct from the neutral card surface. | Agent card | new | — | [View](./shared-5.png) |
| Agent list | Grouped container that holds the agent cards in a single block. Its repeated row is the Agent card component, one per agent. | Agent cards list | new | — | [View](./shared-6.png) |
| Add agent button | Labeled button reading "Add agent" at the right of the roster toolbar. | Roster toolbar | new | — | [View](./shared-7.png) |
| Open chat button | Full-width labeled button reading "Open chat" at the bottom of each agent card. | Agent card | new | — | [View](./shared-8.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Agent roster endpoint | Reads signed-in Hub Home state. The /api/hub-home/agents endpoint controls tracked agents and does not serve the roster. | Agents page roster section, Agent cards list | packages/hub/src/routes/api/hub-home/+server.ts | exists |
| Hub Home reading store | Starts and refreshes the signed-in Hub Home reading and keeps its last complete snapshot for the agents roster. | Agents page data load, Agent cards list | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Hub Home shared source | Provides the shared Hub Home reading and snapshot cache to the Agents page through Svelte context. | Agents page context provider, Agent cards list | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Live agent status updates | Pushes agent status and activity changes into the roster so working, needs-you, and offline states stay current. | Agent cards list, Agents page roster section | packages/hub/src/lib/networking-security/hubLiveUpdates.ts | exists |
| Agent grouping and summary helper | Pure helper that orders agents (Chief of Staff first, then needs you, working, idle, offline) and builds the summary counts line. | Agent cards list, Agents page summary line | NEW | new |
| Needs-you link target | Resolves an agent alert to the matching ask's chat or the needs-you list. | Agent card needs-you alert, Attention status chips | packages/hub/src/components/projects-sessions/followNeedsLink.svelte.ts | exists |
| Agent chat dock state | Opens the shared floating agent chat when a page requests that agent. | Open chat action on agent cards | packages/reports/src/components/projects-sessions/hub-home/HubDock.svelte | exists |
| Add agent action | Uses the existing personal-workspace create-agent client and refreshes the roster through its current action where available. | Add agent button in roster toolbar | packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts | exists |

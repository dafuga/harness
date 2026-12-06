Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubAgentsDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubAgentsDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubAgentsDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Agents Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Agent list | Page section. Left column, 360x768, listing all agents grouped by status in this order: Needs you, Working, Idle, Offline. Each group is an Agent status group. The list has no title or toolbar of its own in the primary design. | HubAgentsDialog | [View](./main-0.png) |
| Agent status group | Reusable control, repeated four times (Needs you, Working, Idle, Offline). An uppercase heading with the status name and a count, such as NEEDS YOU 1 or WORKING 3, above a vertical stack of Agent row controls. | HubAgentsDialog | [View](./main-1.png) |
| Agent row | Reusable control, repeated six times across the status groups. A button row for one agent showing its name, a status label, a single-line summary (the ask, current activity, last activity, or last-seen time), and a meta line with computer, model and elapsed or last-seen time, such as 'primary Mac · Opus 5.5 · 4m'. | HubAgentsDialog | [View](./main-2.png) |
| Agent chat pane | Page section. Right column, 760x768, showing the conversation with the selected agent (Chief of Staff in the primary design). Stacks top to bottom: Chat header, Message thread, Decision buttons, Message composer. | HubAgentsDialog | [View](./main-3.png) |
| Chat header | Page section. Top bar inside the chat pane, 760x72, not the dialog page header. Shows the selected agent's name, its computer and model line (primary Mac · Opus 5.5), and a Needs you status label. | HubAgentsDialog | [View](./main-4.png) |
| Message thread | Page section. Vertical list of four timestamped messages (22:04, 22:26, 22:27, 22:28) in the selected agent's conversation: a morning brief, a staging test report asking to approve the Nudge production window, a question about changes since the last production deploy, and an answer listing two commits. | HubAgentsDialog | [View](./main-5.png) |
| Decision buttons | Reusable control, 760x48 row beneath the thread. Two buttons for the open needs-you ask: a wider 'Approve Sat 09:00' button and a narrower 'Not yet' button. | HubAgentsDialog | [View](./main-6.png) |
| Message composer | Reusable control, 760x80 bar at the bottom of the chat pane. Contains a recipient selector showing 'Chief of Staff', a text input labeled 'Message Chief of Staff...', and an icon-only send button labeled 'Send'. | HubAgentsDialog | [View](./main-7.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Agent status list | Grouped list of agents under the status headings Needs you, Working, Idle and Offline; each group lists its agent rows. | Agent list, Agent status group | adapt | BrokerStatusList | [View](./shared-0.png) |
| Agent status row | Wide strip for one agent showing the agent name with a status badge, an activity line (for example 'Running Nudge real-call tests on staging') and a metadata line (for example 'primary Mac · Opus 5.5 · 4m'). Also covers "Approve Sat 09:00". Also covers "Not yet". (Size variants: 153x36, 80x36) (Style variants: Approve Sat 09:00 [bg:rgb(117, 82, 0);fg:rgb(255, 255, 255);border:rgb(117, 82, 0)], plain, Not yet [bg:rgb(242, 238, 223);fg:rgb(13, 26, 38);border:rgb(207, 214, 224)]) | Agent row, Decision buttons, Agent status list | adapt | BrokerStatusRow | [View](./shared-1.png) |
| Status badge | Small status label reading Needs you, Working, Idle or Offline, shown on each agent row and in the chat header. | Agent row, Chat header | reuse | StatusBadge | [View](./shared-2.png) |
| Message list | Chat list of messages in the message thread; each entry is a card frame holding one message's text and its timestamp. | Message thread | adapt | ItemList | [View](./shared-3.png) |
| Card frame | Boxed container around one chat message's text and its timestamp. | Message thread | reuse | CardFrame | [View](./shared-4.png) |
| Text input | Single-line text field with the placeholder 'Message Chief of Staff...' where the user types a message. | Message composer | reuse | TextInput | [View](./shared-7.png) |
| Icon button | Icon-only button with no visible text, labelled 'Send', that sends the typed message from the composer. Also covers "Close". (Size variant: 32x32) (Style variant: Close [bg:rgb(250, 252, 254);fg:rgb(51, 65, 79);border:rgb(207, 214, 224)]) | Message composer, HubAgentsDialog | adapt | IconOnlyCloseButton | [View](./shared-8.png) |
| Message composer select | The select inside Message composer. | Message composer | reuse | SelectFieldButton | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Agent roster API | Returns the signed-in account's agents across their linked computers, each with status, computer, model, current activity and elapsed or last-seen time for the agents dialog. | Hub Home reading source | packages/hub/src/routes/api/hub-home/agents/+server.ts | exists |
| Linked computer roster service | Gathers agent rows from every computer linked to the account, including computers that are offline, so an offline agent still appears with its last-seen time. | Agent roster API | packages/hub/src/services/networking-security/LinkedHomeService.ts | changes |
| Hub Home reading source | Starts and refreshes the signed-in Hub Home reading that feeds the agents dialog, keeps the last complete snapshot on screen during refreshes, and stops reads when the dialog closes. | Agent roster store | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Agent roster store | Shares the one Hub Home reading with the agents dialog through shared reactive context, exposing the agent rows, needs-you asks and snapshot cache, and applying live updates as agent status changes. | Agent list, Agent chat pane, Selected agent controller | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Agent grouping and time helper | Pure helper that splits agents into needs-you, working, idle and offline groups in that order, builds the working and computer totals, and formats elapsed, last-seen and message clock times. | Agent list, Agent chat pane, Agents dialog | NEW | new |
| Selected agent controller | Holds which agent's chat is open. Starts on the agent that needs you, switches when another agent row is chosen, and keeps the chat pane and composer on the same agent. | Agent list, Agent chat pane, Message composer | NEW | new |
| Agent chat thread API | Loads the selected agent's chat thread with each message and its time, and keeps it current as new messages arrive. | Agent chat pane, Agent reply and decision action | packages/hub/src/routes/api/hub-home/chat/+server.ts | exists |
| Agent reply and decision action | Posts a typed message, or a needs-you decision (approve or not yet), to the selected agent's chat, then refreshes the thread and roster. | Message composer, Decision buttons | packages/hub/src/services/networking-security/linkedHomeChat.ts | changes |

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
| Agent roster | Left agent roster column inside the dialog body, about 360px wide and the full body height. It lists hub agents in two attention groups: a 'NEEDS YOU 1' group with Chief of Staff, and a 'WORKING 3' group with Grok Bot, Harness builder, and Tracker keeper. Each agent entry is a button row showing the agent name, a status label ('Needs you' or 'Working'), a one-line summary (an 'Asks:' prompt for the needs-you agent, task descriptions for the working agents), and a meta line with machine, model, and elapsed time. | HubAgentsDialog | [View](./main-0.png) |
| Agent conversation | Conversation panel for the selected agent, shown here as Chief of Staff. The top bar shows the agent name, its device and model line ('primary Mac · Opus 5.5'), and a 'Needs you' status badge. Beneath it, the message thread lists four timestamped messages (22:04 to 22:28) covering the morning brief, staging test results with a request to approve the Sat 09:00 production window, a question about changes since the last production deploy, and a reply listing two commits. The decision buttons and message composer that follow the thread are handled as separate controls and are not part of this section. | HubAgentsDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| SessionCard | Button-style agent card in the roster with the agent name, a status chip, a summary line, and a meta line for host, model, and elapsed time. | Agent roster | reuse | SessionCard | [View](./shared-1.png) |
| StatusChip | Pill-shaped 24px status label, such as Needs you or Working, shown beside the agent name inside each session card. | SessionCard, Agent conversation | reuse | StatusChip | [View](./shared-2.png) |
| MessageBubble | Repeated thread message item holding a text body and a timestamp; one instance per message in the conversation. (Style variants: incoming [bg:rgb(241, 233, 207);fg:rgb(13, 26, 38);border:rgb(214, 196, 138)], outgoing [bg:color(srgb 0.458824 0.321569 0 / 0.12);fg:rgb(13, 26, 38);border:rgb(226, 194, 98)]) | Agent conversation | new | — | [View](./shared-3.png) |
| ActionButton | Primary answer button that approves the agent's proposed time window, labeled with that window ('Approve Sat 09:00'). Secondary answer button that declines the proposal for now, labeled 'Not yet'. (Size variant: 80x36) (Style variant: Not yet [bg:rgb(242, 238, 223);fg:rgb(13, 26, 38);border:rgb(207, 214, 224)]) | Agent conversation, HubAgentsDialog, Agent roster | reuse | TextButton | [View](./shared-4.png) |
| SelectFieldButton | Compact recipient picker at the start of the message composer showing the current agent name ('Chief of Staff'). | Agent conversation | adapt | SelectFieldButton | [View](./shared-5.png) |
| TextInput | Single-line message field in the composer with the placeholder 'Message Chief of Staff...'. | Agent conversation | reuse | TextInput | [View](./shared-6.png) |
| IconButton | Icon-only send button at the end of the composer that submits the typed message. | Agent conversation | reuse | IconButton | [View](./shared-7.png) |
| HubAgentsDialog button | The button inside HubAgentsDialog, reading "Close". | HubAgentsDialog | reuse | IconOnlyCloseButton | [View](./shared-8.png) |
| Agent roster button | The button inside Agent roster. | Agent roster, Agent roster row | reuse | TextButton | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub agent roster store | Holds the agents reported by the hub, each with its current status, activity or pending request, host computer, model, and the timestamp used for its elapsed time. Applies incoming updates and exposes loading and error state to the dialog. | HubAgentsDialog, Agent list | NEW | new |
| Hub agents API client | Loads the current agent roster from the hub and forwards later status and activity changes to the roster store. Reports failed loads and lost connections back to the store. | Hub agent roster store | NEW | new |
| Agent attention grouping | Assigns each agent to one of four attention groups (needs-you, working, idle, offline), keeps the groups in that fixed order, orders agents within each group, and supplies the agent count shown in each group heading. | Agent list | NEW | new |
| Agent selection store | Tracks which agent is currently selected in the dialog and provides the action that changes the selection, so choosing an agent entry can drive the chat area for that agent. | HubAgentsDialog, Agent list | NEW | new |
| Due time formatter | Converts an agent's elapsed-time timestamp into a compact minutes-or-hours label relative to the current time, for display on each agent entry. | Agent list | PLANNED:HubWorkDialog | reuse-planned |
| Agent conversation store | Holds the ordered message history for each hub agent and supplies the thread of the currently selected agent, covering both agent-written and user-written messages with their timestamps. Adds messages the user sends and messages that arrive for the selected agent while the dialog is open. | Message timeline, Message composer | NEW | new |
| Agent message composer controller | Keeps the unsent draft text for the selected agent, allows sending only when the draft has non-whitespace content, and addresses every message to the currently selected agent. Submits the message through the hub agents API client, clears the draft once it is accepted, and hands the sent message to the agent conversation store. | Message composer | NEW | new |
| Agent decision controller | Tracks the open decision request an agent has raised in its conversation, such as a production approval, and whether the user still has to answer it. Submits the user's choice of approval or deferral through the hub agents API client and records the answer so the request is no longer awaiting the user. | Decision actions | NEW | new |
| Message clock time formatter | Formats message timestamps as absolute local 24-hour clock times (for example 22:04) and provides the matching machine-readable timestamp value. Separate from elapsed-duration formatting. | Message timeline | NEW | new |

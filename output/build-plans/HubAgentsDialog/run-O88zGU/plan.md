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
| Agent roster | Left column (about 360px wide) of the dialog's main content area that lists hub agents under two status headings. The NEEDS YOU 1 heading groups one entry for Chief of Staff, which shows a Needs you badge, a truncated approval request to approve the Nudge production window, and its machine, model, and elapsed time (primary Mac · Opus 5.5 · 4m). The WORKING 3 heading groups three entries, each with a Working badge: Grok Bot (Running Nudge real-call tests on staging; the box · Sol 6.2 · 12m), Harness builder (Hub home redesign mockups; M82 · Opus 5.5 · 38m), and Tracker keeper (Replaying spoke queues after the hub restart; the box · Terra 6.1 · 1h). Every agent entry is a button, and each heading shows the count for its group. | HubAgentsDialog | [View](./main-0.png) |
| Conversation header | Top bar of the open conversation showing the agent name (Chief of Staff), its host and model line (primary Mac · Opus 5.5), and a 'Needs you' status badge. | HubAgentsDialog | [View](./main-1.png) |
| Conversation messages | Thread of four timestamped messages (22:04, 22:26, 22:27, 22:28): the morning brief flagging one item before 09:00; staging test results asking approval of the Nudge production window for Sat 09:00, with the previous deploy as rollback; a question about changes since the last production deploy; and a two-commit summary (carrier-busy retry and copy fix) with passing tests and staging call recordings. | HubAgentsDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Agent row card | Roster row for one agent showing its name, a status badge, an activity line, and a machine, model, and elapsed-time meta line. Repeated for every agent in each status group. (Style variant: plain) | Agent roster | adapt | SessionCard | [View](./shared-1.png) |
| Status badge | Small pill label on the name line of an agent row that shows the agent's state, such as Needs you or Working. | Agent row card, Conversation header | reuse | StatusBadge | [View](./shared-2.png) |
| Message bubble | Message surface holding body text and a timestamp; repeated for each message in the thread, with varying widths. (Style variants: incoming [bg:rgb(241, 233, 207);fg:rgb(13, 26, 38);border:rgb(214, 196, 138)], outgoing [bg:color(srgb 0.458824 0.321569 0 / 0.12);fg:rgb(13, 26, 38);border:rgb(226, 194, 98)]) | Conversation messages | new | — | [View](./shared-3.png) |
| Confirm answer button | Primary inline action that confirms the agent's offered answer, placed beside the decline option. Also covers "Not yet". (Size variant: 81x36) (Style variant: Not yet [bg:rgb(242, 238, 223);fg:rgb(13, 26, 38);border:rgb(207, 214, 224)]) | Conversation messages, HubAgentsDialog | reuse | ConfirmAnswerButton | [View](./shared-4.png) |
| Select field button | Compact recipient selector at the start of the composer that shows which agent the message goes to. | Conversation messages | adapt | SelectFieldButton | [View](./shared-6.png) |
| Text input | Single-line composer field with placeholder text addressed to the selected agent. | Conversation messages | reuse | TextInput | [View](./shared-7.png) |
| Icon button | Icon-only send control at the end of the composer with an accessible 'Send' label. | Conversation messages | reuse | IconButton | [View](./shared-8.png) |
| HubAgentsDialog button | The button inside HubAgentsDialog, reading "Close". | HubAgentsDialog | reuse | IconOnlyCloseButton | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub agent roster client | Data source that fetches the hub's agent roster, including each agent's status, current task or pending request, machine, model, and elapsed time, and keeps those values current while the dialog is open. | Agent roster store | NEW | new |
| Agent roster store | Holds the loaded agent records and their loading state for the dialog and supplies the full agent set to the agent list. | HubAgentsDialog, Agent list section | NEW | new |
| Agent grouping and summary helper | Places each agent into one of four ordered groups (needs-you, working, idle, offline) based on its status, and provides each group's agent count for its heading. | Agent list section | PLANNED:HubAgentsPage | reuse-planned |
| Agent card summary formatter | Converts one agent record into card text: the pending request for an agent that needs the user, otherwise its current task, plus a meta line of machine, model, and compact elapsed time such as minutes or hours. | Agent card | NEW | new |
| Agent selection action | Records which agent is active in the dialog and updates it when an agent card is chosen, so the chat section shows the selected agent. | Agent card, HubAgentsDialog | NEW | new |
| Agent conversation client | Data source for one agent's conversation. Loads the agent's message history and posts new messages and approval decisions to it. | Agent conversation store, Approval decision action | NEW | new |
| Agent conversation store | Holds the message thread for the selected agent in time order, reloads the thread when the selected agent changes, and tracks loading and sending states as messages are added. | Message feed, Message composer controller, Approval decision action | NEW | new |
| Message composer controller | Owns the draft text for the selected agent's composer, allows sending only when the draft has content, submits the draft as a new message through the conversation store, and clears it after a successful send. | Message composer | NEW | new |
| Approval decision action | Finds the open approval request in the selected agent's thread, sends the user's approve or defer decision for it, and updates the thread with the outcome. | Approval action bar | NEW | new |
| Timestamp and commit formatting helper | Formats message timestamps as local 24-hour clock times for display in the thread. | Message feed | PLANNED:HubExplorerPage | reuse-planned |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/hub-agents-dialog/Desktop.html | 1440x960 | [View](./artboard-0.png) |
| desktop | dark | designs/hub-agents-dialog/Desktop.html | 1440x960 | [View](./artboard-0.dark.png) |
| tablet | light | — | — | not pictured: the approved design has no tablet artboard |
| tablet | dark | — | — | not pictured: the approved design has no tablet artboard |
| phone | light | designs/hub-agents-dialog/Phone.html | 390x1700 | [View](./artboard-1.png) |
| phone | dark | designs/hub-agents-dialog/Phone.html | 390x1700 | [View](./artboard-1.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| HubAgentsDialog | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | — | — | [View](./artboard-1.png) | [View](./artboard-1.dark.png) |
| Agent roster | [View](./main-0.png) | [View](./main-0.dark.png) | — | — | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| Conversation header | [View](./main-1.png) | [View](./main-1.dark.png) | — | — | [View](./main-1.phone.png) | [View](./main-1.phone.dark.png) |
| Conversation messages | [View](./main-2.png) | [View](./main-2.dark.png) | — | — | [View](./main-2.phone.png) | [View](./main-2.phone.dark.png) |
| Agent row card | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| Status badge | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| Message bubble | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| Confirm answer button | [View](./shared-4.png) | [View](./shared-4.dark.png) | — | — | — | — |
| Select field button | [View](./shared-6.png) | [View](./shared-6.dark.png) | — | — | — | — |
| Text input | [View](./shared-7.png) | [View](./shared-7.dark.png) | — | — | — | — |
| Icon button | [View](./shared-8.png) | [View](./shared-8.dark.png) | — | — | — | — |
| HubAgentsDialog button | [View](./shared-5.png) | [View](./shared-5.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Dialog frame | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |
| Page header | [View](./layout-2.png) | [View](./layout-2.dark.png) | — | — | — | — |

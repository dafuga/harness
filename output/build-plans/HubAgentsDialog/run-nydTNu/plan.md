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
| Agent list column | Left column (360x768) listing the signed-in account's agents in four status groups, in order: Needs you, Working, Idle, Offline. Each group has an uppercase heading with its count (NEEDS YOU 1, WORKING 3, IDLE 1, OFFLINE 1) followed by that group's agent cards. | HubAgentsDialog | [View](./main-0.png) |
| Agent card | Reusable row control (336x88) repeated once per agent across the status groups (six instances in the primary design). Each card shows the agent name, a status badge (Needs you, Working, Idle, or Offline), a one-line activity or ask summary, and a meta line with computer, model, and recency (for example, primary Mac · Opus 5.5 · 4m, or Last seen yesterday 18:40 for offline agents). | HubAgentsDialog | [View](./main-1.png) |
| Chief of Staff chat header | Header row at the top of the chat panel (760x72) showing the Chief of Staff name, its computer and model line (primary Mac · Opus 5.5), and a Needs you status badge. This is the chat panel's own header, not the dialog or page header. | HubAgentsDialog | [View](./main-2.png) |
| Chief of Staff message thread | Scrollable conversation area (760x560) of timestamped messages from Chief of Staff and Grok Bot. It includes the morning brief, the staging test results with the Nudge production window ask, a follow-up question about changes since the last production deploy, and a summary of the two commits, each with a time stamp. | HubAgentsDialog | [View](./main-3.png) |
| Needs-you decision actions | Action row (760x48) with two buttons for responding to Chief of Staff's pending ask: Approve Sat 09:00 (primary, 152x40) and Not yet (80x40). | HubAgentsDialog | [View](./main-4.png) |
| Message composer | Composer bar (760x80) for sending a message to Chief of Staff. It holds a recipient listbox showing the Chief of Staff option, a text input with the placeholder Message Chief of Staff..., and a Send icon button (40x40). | HubAgentsDialog | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Generic box that surrounds and groups content. On the primary it shows as the box behind each agent tile and each chat message bubble. | Agent status tile, Message bubble | new | — | [View](./shared-0.png) |
| Agent status tile | Clickable 336x88 box for one agent. Shows the agent name, a Status badge, a task line, and a meta line with machine, model and elapsed time, such as 'primary Mac · Opus 5.5 · 4m'. Appears in the NEEDS YOU, WORKING, IDLE and OFFLINE groups. | Agent card, Agent list column | new | — | [View](./shared-1.png) |
| Group heading | Uppercase h3 heading that names an agent state group with its count, such as NEEDS YOU 1, WORKING 3, IDLE 1 and OFFLINE 1. Sized 336x32. | Agent list column | new | — | [View](./shared-2.png) |
| Status badge | Small label holding one agent state text: Needs you (80x24), Working (64x24), Idle (40x24) or Offline (56x24). Used inside agent tiles and in the Chief of Staff chat header. | Agent card, Chief of Staff chat header | new | — | [View](./shared-3.png) |
| Message bubble | Box holding one chat message: a paragraph of text and its timestamp, such as 22:04. Sized from 392x64 to 512x88 on the primary. | Chief of Staff message thread | new | — | [View](./shared-4.png) |
| Decision action button | Native decision action button with visible label and caller-owned activation handler. Match the desktop source exactly: 36px height, 16px inline padding, 9px radius, 13px text at weight 600, and the primary and secondary paint roles. Follow the phone board's 44px touch targets. | Needs-you decision actions | new | — | [View](./shared-5.png) |
| Message text field | Native text field whose visible placeholder and accessible name are passed by the caller. The approved desktop e271 input is 540x36px with 4px inline padding, transparent fill, no border, and normal 14px type. Expose a callback or binding for typing and use the shared muted text color for the placeholder. | Message composer | new | — | [View](./shared-6.png) |
| Recipient listbox | Listbox (104x32) with one option labelled Chief of Staff, showing which agent the message is addressed to. | Message composer | new | — | [View](./shared-7.png) |
| Send icon button | Icon-only 40x40 button holding a 16x16 icon, with the accessible label Send, used to submit the typed message. | Message composer | new | — | [View](./shared-8.png) |
| Close icon button | Icon-only 32x32 button holding a 16x16 icon, with the accessible label Close, placed in the dialog's top bar. | HubAgentsDialog | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Agent roster API | Serves the signed-in account's agent roster across its linked computers, including each agent's state, computer, model, and latest activity. | Agent list column, Agent grouping and formatting helper | packages/hub/src/routes/api/hub-home/agents/+server.ts | exists |
| Linked computer agent reads | Reads agent views from each linked computer over the encrypted device connection. Must also cover offline computers so their agents appear with a last-seen time. | Agent roster API | packages/hub/src/services/networking-security/LinkedHomeService.ts | changes |
| Shared Hub Home reading store | Shares one reactive Hub Home reading, snapshot cache, and live updates across the dialog so the agent list and chat stay in step. | Agent list column, Chief of Staff chat panel | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Live agent status updates | Pushes live changes to agent state and activity into the open roster and chat. | Shared Hub Home reading store | packages/hub/src/lib/networking-security/hubLiveUpdates.ts | exists |
| Chief of Staff chat API | Accepts a message to Chief of Staff and serves the chat thread for the chat panel. | Chief of Staff chat workflow | packages/hub/src/routes/api/hub-home/chat/+server.ts | exists |
| Chief of Staff chat workflow | Runs the send-and-load workflow behind the Chief of Staff chat, including composer submit and thread refresh. | Chief of Staff chat panel, Chief of Staff chat API | packages/hub/src/services/networking-security/linkedHomeChat.ts | exists |
| Agent grouping and formatting helper | Pure helper that groups agents into Needs you, Working, Idle, and Offline, orders them within each group, computes the header counts, and formats activity and last-seen times. | Agent list column, Agents dialog | NEW | new |
| Needs-you decision action | Submits the Approve or Not yet decision on Chief of Staff's pending ask and updates the needs-you state once the decision is recorded. | Chief of Staff chat panel | NEW | new |
| Agents dialog controller | Tracks dialog open and close, which agent the chat panel is showing, and the message draft held in the composer. | Agents dialog | NEW | new |

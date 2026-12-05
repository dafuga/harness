Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | ThreadPage | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | ThreadPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Thread Page | The complete approved page. | — | [View](./artboard-0.png) |
| Thread tabs | Two thread selector buttons, Thread #1 and Thread #3, in a row at the top of the conversation area. They switch the selected thread. | ThreadPage | [View](./main-0.png) |
| Conversation list | A section under the Conversation heading containing an ordered list of two conversation entries: 'Move the search box above the results table.' and 'Version 3 places the search box above the results table.' | ThreadPage | [View](./main-1.png) |
| Status line | A small status indicator with a status icon and the text Ready, shown beside the composer and reflecting the conversation status. | ThreadPage | [View](./main-2.png) |
| Visual plan summary | A one-line muted summary reading 'Visual plan · 3 design options' above the composer. | ThreadPage | [View](./main-3.png) |
| Composer | A multi-line text area with the placeholder 'Ask a question, plan a design, or request a code change.' for entering the message to send. | ThreadPage | [View](./main-4.png) |
| Mode buttons | A row of four equal mode buttons, Comment, Ask, Plan and Change, that select the composer mode. | ThreadPage | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | The bordered or filled box that groups a block of content. It shows as a rounded surface behind the conversation block and the composer block. | Conversation list, Composer | new | — | [View](./shared-0.png) |
| Conversation card | The specific card built from the card frame that holds the conversation heading, the thread tab buttons and the message list. | Conversation list | new | — | [View](./shared-1.png) |
| Composer card | The specific card built from the card frame that holds the visual plan line, the request text input and the mode option buttons. | Composer | new | — | [View](./shared-2.png) |
| Section heading | A bold heading line at the top of a content block, showing the text Conversation. | Conversation list | new | — | [View](./shared-3.png) |
| Thread tab button | A small labelled button that selects a thread, shown as Thread #1 and Thread #3 side by side. | Thread tabs | new | — | [View](./shared-4.png) |
| Message list | An ordered list that stacks the messages of the selected thread. | Conversation list | new | — | [View](./shared-5.png) |
| Message row | One repeated list item showing a single message sentence, such as the search box move request and its version 3 reply. | Message list | new | — | [View](./shared-6.png) |
| Status badge | A small status marker with a dot icon and the text Ready. | Status line | new | — | [View](./shared-7.png) |
| Request text input | A multi-line text field that shows the placeholder prompt asking for a question, design plan or code change. | Composer | new | — | [View](./shared-8.png) |
| Mode option button | One of four equal labelled buttons, Comment, Ask, Plan and Change, that sets the composer mode. | Mode buttons | new | — | [View](./shared-9.png) |
| Close icon button | An icon-only button showing a cross mark, labelled Close conversation, placed at the top right of the header. | Page header | new | — | [View](./shared-10.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Thread entity source | Combine a catalog entity with its contract, sources, designs, shared threads and first history page for the thread view. | Conversation list, Thread tabs, Thread header | packages/hub/src/routes/api/[...path]/hub-projection-service/hubEntity.ts | exists |
| Thread display records | Convert shared threads and their comments into display records for the conversation list and thread tabs. | Conversation list, Thread tabs | packages/hub/src/routes/api/[...path]/hub-projection-service/hubThreads.ts | exists |
| Design version context | Expose the committed design versions and option count behind the version label, selected region and visual plan summary. | Thread header, Visual plan summary | packages/hub/src/routes/api/[...path]/hub-projection-service/hubDesigns.ts | exists |
| Thread selection state | Hold the selected thread and the conversation status (for example Ready) shown beside the composer. | Thread tabs, Status line | packages/hub/src/lib/stores/projects-sessions/session.svelte.ts | exists |
| Composer mode state | Track the active composer mode (Comment, Ask, Plan or Change) and the composer text, and reset them when the thread changes. | Composer, Mode buttons | NEW | new |
| Send composer message action | Submit the composer text in the chosen mode as an outgoing draft for the selected thread. | Composer, Mode buttons | packages/hub/src/routes/(projects-sessions)/api/outgoing-drafts/+server.ts | exists |

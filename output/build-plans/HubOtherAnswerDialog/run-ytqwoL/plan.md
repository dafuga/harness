Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubOtherAnswerDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubOtherAnswerDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubOtherAnswerDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Other Answer Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Agent question | Question block at the top of the dialog body (e194 and its paragraph e195, 472x56) showing the agent's pending question text, "The agent's question". | HubOtherAnswerDialog | [View](./main-0.png) |
| Answer input | Answer field group (e196, 472x304) containing the "Your answer" label (e197) and a multi-line textarea (e198, placeholder "Write your answer…", 472x280) where the user types the reply. | HubOtherAnswerDialog | [View](./main-1.png) |
| Dialog actions | Footer (e199, 520x72) with two buttons: a "Cancel" button (e200, 88x40) and a "Send answer" button (e201, 128x40). | HubOtherAnswerDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Answer textarea | Multi-line text input for writing the answer. Shows the placeholder "Write your answer…" and is labeled "Your answer". Rough size 472x280. | Answer input | new | — | [View](./shared-0.png) |
| Cancel button | Button with the visible text "Cancel". Rough size 88x40. | Dialog actions | new | — | [View](./shared-1.png) |
| Send answer button | Button with the visible text "Send answer". Rough size 128x40. | Dialog actions | new | — | [View](./shared-2.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Agent question source | Provides the shared Hub Home reading so the dialog can read the agent's pending question. | HubOtherAnswerDialog | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Hub Home reading refresh | Refreshes the signed-in Hub Home snapshot after an answer is sent so the ask disappears from the list. | Send answer action | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Answer send endpoint | Posts the typed answer to the agent's chat on the Hub Home chat endpoint. | Send answer action | packages/hub/src/routes/api/hub-home/chat/+server.ts | exists |
| Other answer dialog controller | Owns the answer draft text, trimmed-empty validation, submitting state, and dialog open/close. | HubOtherAnswerDialog | NEW | new |
| Send answer action | Submits the trimmed answer to the chat endpoint, tracks pending and error state, refreshes the reading, and closes the dialog on success. | HubOtherAnswerDialog | NEW | new |

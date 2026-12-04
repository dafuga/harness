Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubConfirmAnswerDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubConfirmAnswerDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubConfirmAnswerDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Confirm Answer Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Decision summary | Message block at the top of the dialog body. Shows the question 'This is a {decision kind} decision. Answer {option label}?' as a paragraph with inline kind and option-label placeholders, followed by a row with an icon (e202) and the {option effect} text describing what the answer does. Phone alternate uses the same content (e7 with e8 and e9). | HubConfirmAnswerDialog | [View](./main-0.png) |
| Answer actions | Action row at the bottom of the dialog body with two buttons: a Cancel button (80x32 on desktop) that dismisses without answering, and a Confirm answer button (136x32 on desktop) that submits the chosen option. On phone, the same two actions stack as full-width buttons (360x48 each), with Confirm answer above Cancel. | HubConfirmAnswerDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| SectionHeading | Heading text element (h2) reading "Confirm answer" at the top of the dialog, rendered as a 128x24 text line with no visible border or fill. | HubConfirmAnswerDialog | new | — | [View](./shared-0.png) |
| CancelButton | Secondary button labeled "Cancel" in the bottom action row, 80x32, placed before the confirm button in the row. | Answer actions | new | — | [View](./shared-1.png) |
| ConfirmAnswerButton | Button labeled "Confirm answer" in the bottom action row, 136x32, placed after the Cancel button in the row. | Answer actions | new | — | [View](./shared-2.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Pending decision source | Reads the decision ask (its kind and options) from the shared Hub Home snapshot so the dialog shows the ask the user chose. | HubConfirmAnswerDialog | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Decision wording helper | Pure formatter that builds the confirmation sentence and the option effect text from the decision kind and the selected option label. | HubConfirmAnswerDialog | packages/hub/src/components/projects-sessions/hubHomeNotificationText.ts | changes |
| Ask answer API client | Calls the endpoint that records the chosen option as the answer to a decision ask. | Confirm answer action | NEW | new |
| Confirm answer action | Mutation that submits the selected answer, refreshes the Hub Home snapshot on success, and reports failure without closing the dialog. | HubConfirmAnswerDialog | NEW | new |
| Answer dialog controller | Open and close state for the confirmation dialog, with a submitting guard so repeated clicks on Confirm answer send one request and Cancel dismisses without answering. | HubConfirmAnswerDialog | NEW | new |

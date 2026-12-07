Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubOtherAnswerDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubOtherAnswerDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubOtherAnswerDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | HubOtherAnswerDialog | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-3.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Other Answer Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Question | Top block of the dialog that shows where the question came from and what it asks: the 'Question from Atlas' source line (e95) above the question text 'Which environment should Cedar deploy to?' (e96). Container e94. | HubOtherAnswerDialog | [View](./main-0.png) |
| Answer draft | Reply entry area below the question: the 'Your answer' label (e98), a multi-line text field (e99) holding the draft 'Staging, but only after the smoke tests pass.', and a character counter reading '45 / 280' (e100, e101). Container e97. | HubOtherAnswerDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| AnswerTextarea | Multi-line text input for the user's answer, holding the draft text. | Answer draft | reuse | AnswerTextarea | [View](./shared-0.png) |
| LabeledFormRow | Form row showing a field label ('Your answer') above its input. | Answer draft | reuse | LabeledFormRow | [View](./shared-1.png) |
| TextButton | Text button for the Cancel action. Also covers "Send answer". (Size variant: 126x44) (Style variant: Send answer [bg:rgb(117, 82, 0);fg:rgb(255, 255, 255);border:rgb(117, 82, 0)]) | HubOtherAnswerDialog | reuse | TextButton | [View](./shared-2.png) |
| HubOtherAnswerDialog button | The button inside HubOtherAnswerDialog, reading "Close". | HubOtherAnswerDialog | reuse | IconOnlyCloseButton | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| pending-question-source | Supplies the pending hub question shown in the dialog: the question text, the name of the agent that asked it, and the identifier needed to send the answer back. | HubOtherAnswerDialog, question prompt section | NEW | new |
| answer-draft-store | Holds the answer text being composed in the dialog, including any text already present when it opens. Enforces the 280-character maximum, provides the character count against that maximum, reports whether the text can be sent (non-empty and within the limit), and clears when the dialog closes or the answer is sent. | answer composer section, send-answer-action, other-answer-controller | NEW | new |
| hub-answer-client | Submits the answer text for the pending question to the hub. Returns a success result or a failure reason so the dialog can report errors without discarding the typed answer. | send-answer-action | NEW | new |
| send-answer-action | Handles the send control: checks the draft against the send rules, submits it through the hub answer client, closes the dialog on success, and surfaces failures while keeping the draft intact. | send control | NEW | new |
| other-answer-controller | Owns the dialog's open state and dismissal. The close and cancel controls close the dialog without sending anything and clear the draft. | dismiss controls, send-answer-action | NEW | new |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/hub-other-answer-dialog-redraw/Desktop.html | 1440x900 | [View](./artboard-0.png) |
| desktop | dark | designs/hub-other-answer-dialog-redraw/Desktop.html | 1440x900 | [View](./artboard-0.dark.png) |
| tablet | light | designs/hub-other-answer-dialog-redraw/Tablet.html | 834x1194 | [View](./artboard-1.png) |
| tablet | dark | designs/hub-other-answer-dialog-redraw/Tablet.html | 834x1194 | [View](./artboard-1.dark.png) |
| phone | light | designs/hub-other-answer-dialog-redraw/Phone.html | 390x844 | [View](./artboard-2.png) |
| phone | dark | designs/hub-other-answer-dialog-redraw/Phone.html | 390x844 | [View](./artboard-2.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| HubOtherAnswerDialog | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | [View](./artboard-1.png) | [View](./artboard-1.dark.png) | [View](./artboard-2.png) | [View](./artboard-2.dark.png) |
| Question | [View](./main-0.png) | [View](./main-0.dark.png) | [View](./main-0.tablet.png) | [View](./main-0.tablet.dark.png) | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| Answer draft | [View](./main-1.png) | [View](./main-1.dark.png) | [View](./main-1.tablet.png) | [View](./main-1.tablet.dark.png) | [View](./main-1.phone.png) | [View](./main-1.phone.dark.png) |
| AnswerTextarea | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| LabeledFormRow | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| TextButton | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| HubOtherAnswerDialog button | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Dialog frame | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |
| Page header | [View](./layout-2.png) | [View](./layout-2.dark.png) | — | — | — | — |
| Phone tab bar | — | — | — | — | [View](./layout-3.png) | [View](./layout-3.dark.png) |

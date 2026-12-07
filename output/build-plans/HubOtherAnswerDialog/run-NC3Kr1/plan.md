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
| Question | The open question from Atlas that this dialog is answering. Shows the 'Question from Atlas' source label above the prompt text 'Which environment should Cedar deploy to?'. | HubOtherAnswerDialog | [View](./main-0.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| AnswerTextarea | Multi-line answer input holding the typed reply, with a 280-character limit counter shown beneath it. | LabeledFormRow | reuse | AnswerTextarea | [View](./shared-0.png) |
| LabeledFormRow | Form row with the 'Your answer' label above the answer field. | HubOtherAnswerDialog | reuse | LabeledFormRow | [View](./shared-1.png) |
| ActionButton | Action button labeled 'Send answer' that submits the typed answer. Also covers "Cancel". (Size variant: 85x44) (Style variant: Cancel [bg:rgb(255, 255, 255);fg:rgb(13, 26, 38);border:rgb(178, 184, 191)]) | HubOtherAnswerDialog | reuse | TextButton | [View](./shared-2.png) |
| HubOtherAnswerDialog button | The button inside HubOtherAnswerDialog, reading "Close". | HubOtherAnswerDialog | reuse | IconOnlyCloseButton | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Atlas question source | Supplies the open Atlas question that this dialog is answering, including the prompt text and an identifier that the answer submission can target. Read-only; holds no answer state. | HubOtherAnswerDialog | NEW | new |
| Other answer draft store | Holds the in-progress answer text for the open question, exposes the live character count and characters remaining against the 280-character limit, and resets when the dialog is cancelled, closed, or the answer is sent. | HubOtherAnswerDialog | NEW | new |
| Answer length rules | Pure helper that defines the 280-character maximum, counts answer characters, and reports whether an answer can be sent (non-empty after trimming and within the limit). Shared by the draft store and the submission client so both apply the same rule. | Other answer draft store, Atlas answer submission client | NEW | new |
| Atlas answer submission client | Sends the trimmed answer for the open Atlas question back to Atlas and returns either success or an error to the dialog. Refuses to send when the answer length rules fail. | HubOtherAnswerDialog | NEW | new |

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
| AnswerTextarea | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| LabeledFormRow | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| ActionButton | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| HubOtherAnswerDialog button | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Dialog frame | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |
| Page header | [View](./layout-2.png) | [View](./layout-2.dark.png) | — | — | — | — |
| Phone tab bar | — | — | — | — | [View](./layout-3.png) | [View](./layout-3.dark.png) |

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
| Question from Atlas | Shows the question source label "Question from Atlas" and the question "Which environment should Cedar deploy to?" | HubOtherAnswerDialog | [View](./main-0.png) |
| Your answer | Shows the "Your answer" label, a text area containing "Staging, but only after the smoke tests pass.", and the character count "45 / 280" | HubOtherAnswerDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Answer textarea | Multi-line text input for the answer in the Your answer section | Your answer | reuse | AnswerTextarea | [View](./shared-0.png) |
| Action button | Secondary button labeled Cancel in the dialog footer. Also covers "Send answer". (Size variant: 125x44) (Style variant: Send answer [bg:rgb(117, 82, 0);fg:rgb(255, 255, 255);border:rgb(117, 82, 0)]) | HubOtherAnswerDialog | reuse | TextButton | [View](./shared-1.png) |
| HubOtherAnswerDialog button | The button inside HubOtherAnswerDialog, reading "Close". | HubOtherAnswerDialog | reuse | IconOnlyCloseButton | [View](./shared-2.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| HubQuestionAnswerClient | Submits a free-text answer to a pending hub question after validating it against the 280-character limit. | HubOtherAnswerDialog | NEW | new |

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
| Question from Atlas | [View](./main-0.png) | [View](./main-0.dark.png) | [View](./main-0.tablet.png) | [View](./main-0.tablet.dark.png) | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| Your answer | [View](./main-1.png) | [View](./main-1.dark.png) | [View](./main-1.tablet.png) | [View](./main-1.tablet.dark.png) | [View](./main-1.phone.png) | [View](./main-1.phone.dark.png) |
| Answer textarea | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| Action button | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| HubOtherAnswerDialog button | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Dialog frame | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |
| Page header | [View](./layout-2.png) | [View](./layout-2.dark.png) | — | — | — | — |
| Phone tab bar | — | — | — | — | [View](./layout-3.png) | [View](./layout-3.dark.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Project Gate Page | The complete approved page. | — | [View](./artboard-0.png) |
| Logo and lock heading | Top of the gate panel: the Harness Hub logo mark followed by the "Atlas is locked" heading. | ProjectGatePage | [View](./main-0.png) |
| Unlock explanation | One line of text in the gate panel reading "Studio Mac unlocks Atlas after your phone approves it." It explains how Atlas gets unlocked. | ProjectGatePage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | 520 by 304 panel that holds the gate content: logo, lock heading, sign-in button, and unlock explanation. | ProjectGatePage | reuse | CardFrame | [View](./shared-0.png) |
| Logo mark | Harness Hub logo image at about 48 by 48, placed above the lock heading. | Logo and lock heading | reuse | PageHeaderMark | [View](./shared-1.png) |
| Sign-in button component | Full-width labeled action at about 440 by 48 with a small leading icon and the label 'Sign in with Google'. | ProjectGatePage | adapt | LabeledIconButton | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Atlas lock state store | Holds whether Atlas is locked on this Studio Mac and whether a phone approval is still pending. Supplies the locked state that the gate page displays. | ProjectGatePage, Phone approval status checker | NEW | new |
| Atlas lock status client | Fetches whether Atlas is currently locked for this Studio Mac and passes the result to the lock state store. | Atlas lock state store | NEW | new |
| Google sign-in action | Starts Google sign-in when the sign-in button is activated, saves the signed-in session, and begins the sign-in code request and approval wait. | ProjectGatePage sign-in button | packages/hub/src/components/accounts-access/login-panel/googleButton.ts | changes |
| Sign-in code client | Requests the sign-in code for this Studio Mac after Google sign-in and reads whether the phone has approved that code. | Google sign-in action, Phone approval status checker | NEW | new |
| Phone approval status checker | Checks the approval state of the pending sign-in code and, once the phone approves, tells the lock state store that Atlas is unlocked. | Google sign-in action | NEW | new |
| Sign-in session store | Keeps the signed-in Google session for this Studio Mac so the gate knows who is waiting for phone approval. | Google sign-in action, Phone approval status checker | NEW | new |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/project-gate-page-redraw/Desktop.html | 1440x900 | [View](./artboard-0.png) |
| desktop | dark | designs/project-gate-page-redraw/Desktop.html | 1440x900 | [View](./artboard-0.dark.png) |
| tablet | light | designs/project-gate-page-redraw/Tablet.html | 834x1194 | [View](./artboard-1.png) |
| tablet | dark | designs/project-gate-page-redraw/Tablet.html | 834x1194 | [View](./artboard-1.dark.png) |
| phone | light | designs/project-gate-page-redraw/Phone.html | 390x844 | [View](./artboard-2.png) |
| phone | dark | designs/project-gate-page-redraw/Phone.html | 390x844 | [View](./artboard-2.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| ProjectGatePage | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | [View](./artboard-1.png) | [View](./artboard-1.dark.png) | [View](./artboard-2.png) | [View](./artboard-2.dark.png) |
| Logo and lock heading | [View](./main-0.png) | [View](./main-0.dark.png) | [View](./main-0.tablet.png) | [View](./main-0.tablet.dark.png) | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| Unlock explanation | [View](./main-2.png) | [View](./main-2.dark.png) | [View](./main-1.tablet.png) | [View](./main-1.tablet.dark.png) | [View](./main-1.phone.png) | [View](./main-1.phone.dark.png) |
| Card frame | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| Logo mark | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| Sign-in button component | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |

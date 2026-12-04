Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | PrivateBrowserViewerPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Private Browser Viewer Page | The complete approved page. | — | [View](./artboard-0.png) |
| Browser toolbar | Top bar of the viewer (1176x56). Holds the back, forward and reload buttons (32x32 each), the address field showing https://auth.openai.com/log-in with a type button, and the Take over and End session buttons (96x32 and 104x32). | PrivateBrowserViewerPage | [View](./main-0.png) |
| Remote login card | Sign-in card (360x128) in the remote page viewport. Shows the Email address and Personal account options and a full-width Continue button (360x48). | PrivateBrowserViewerPage | [View](./main-1.png) |
| Session status footer | Single-line status text (1176x16) below the remote page. Reads 'Hidden on daniel-primary-mbp · agent driving · task Rotate OpenAI key'. | PrivateBrowserViewerPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Bordered or filled box that wraps the email label, the account value and the Continue button in the login area (360x128). | Sign-in card | new | — | [View](./shared-0.png) |
| Sign-in card | Specific login card built from the card frame. It shows the Email address label, the Personal account value and a Continue button. | Remote login card | new | — | [View](./shared-1.png) |
| Label value pair | Caption 'Email address' paired with the value 'Personal account' inside the sign-in card. | Sign-in card | new | — | [View](./shared-2.png) |
| Address text input | Field labeled Address (768x32) that shows a leading 16px icon and the URL https://auth.openai.com/log-in as a link. | Browser toolbar | new | — | [View](./shared-3.png) |
| Icon-only toolbar button | 32x32 buttons with accessible labels Back, Forward, Reload and Type. Each shows only a 16px icon and no visible text. | Browser toolbar | new | — | [View](./shared-4.png) |
| Text toolbar button | Buttons labeled Take over (96x32) and End session (104x32) that show visible text in the browser toolbar. | Browser toolbar | new | — | [View](./shared-5.png) |
| Continue button | Button labeled Continue (360x48) at the bottom of the sign-in card. | Sign-in card | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Remote viewer session store / API | Holds the live state of the private remote browser session (computer, driving agent, linked task, take-over mode) and the connection that feeds this viewer. | Remote page area, Browser toolbar, Session status footer, Take over control, End session control | packages/hub/src/utils/browser-bridge/browserBridge.ts | changes |
| Viewer device key store | Keeps this viewer's device key pair for the account and linked computer so the remote session reconnects as the same device. | Remote viewer session store / API | packages/hub/src/utils/networking-security/browserDeviceKeys.ts | exists |
| Remote page navigation actions | Back, forward, reload and address-entry commands sent to the remote browser page, plus the address value shown in the address field. | Browser toolbar navigation buttons, Address field | NEW | new |
| Take-over and end-session actions | Mutations that switch the remote browser from agent driving to user control and that end the private browser session. | Take over control, End session control | NEW | new |
| Session status line helper | Pure helper that composes the hidden-session status line from the computer name, driving state and linked task name. | Session status footer | NEW | new |
| Remote sign-in handoff controller | Tracks which sign-in option the user chose on the remote login page (email address or personal account) and runs the continue step. | Remote login card | NEW | new |

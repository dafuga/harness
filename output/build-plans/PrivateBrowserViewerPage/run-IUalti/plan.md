Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | PrivateBrowserViewerPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Private Browser Viewer Page | The complete approved page. | — | [View](./artboard-0.png) |
| Browser toolbar | Top bar of the page content (1176x56; elements e52-e74). Contains, in order: a cluster of three 32x32 icon buttons with 16x16 icons labeled Back, Forward and Reload (e53-e61); an Address display (768x32; e64-e68) with a small icon and the current URL shown as a link, https://auth.openai.com/log-in; a 32x32 icon button labeled Type (e69-e70); and two text buttons, Take over (96x32) and End session (104x32) (e73-e74). | PrivateBrowserViewerPage | [View](./main-0.png) |
| Remote page viewer | Large content area directly below the toolbar (1176x664; elements e75-e76). Shows the remote browser page as opaque embedded content filling the full area. The approved design has no buttons or other controls inside this area. | PrivateBrowserViewerPage | [View](./main-1.png) |
| Session status line | Single line of text (1176x16; element e81) below the viewer, the last item in the page content. States in one sentence the computer the session is hidden on, who is driving it, and the linked task. Approved text: "Hidden on daniel-primary-mbp · agent driving · task Rotate OpenAI key". | PrivateBrowserViewerPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Icon button | Icon-only toolbar button, 32px square, showing a 16px icon with no visible text. Used for Back, Forward, Reload and Type in the browser toolbar. | Browser toolbar | adapt | IconOnlyCloseButton | [View](./shared-0.png) |
| Address field | 32px-tall address field, accessibly labelled Address, showing the URL https://auth.openai.com/log-in as a link and containing a 16px icon. | Browser toolbar | adapt | TextInput | [View](./shared-1.png) |
| Action button | Text-labelled button, 32px tall, showing only its visible text with no icon. Used for Take over and End session in the browser toolbar. (Size variant: 107x34) (Style variant: End session [plain]) | Browser toolbar | reuse | TextButton | [View](./shared-2.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Private browser session store / API | Loads the private browser session this viewer shows, including the host computer, the current address, who is driving it (agent or the signed-in person), and the linked task, and keeps it up to date as those change. | Browser toolbar, Remote page viewer, Session status line | NEW | new |
| Remote page content feed | Supplies the live content of the remote page to the viewer area and refreshes it as the remote page changes. | Remote page viewer | NEW | new |
| Browser navigation and typing commands | Sends back, forward, reload, and type-into-page commands to the remote browser session. | Browser toolbar | NEW | new |
| Take-over and end-session actions | Mutation actions that move control of the session to the signed-in person and end the private browser session. | Browser toolbar | NEW | new |
| Session display helper | Pure formatting helper that produces the address text shown in the toolbar and the status sentence from the session's computer, driver, and task. | Browser toolbar, Session status line | NEW | new |

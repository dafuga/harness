Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | PrivateBrowserViewerPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Private Browser Viewer Page | The complete approved page. | — | [View](./artboard-0.png) |
| Browser toolbar | Top row of the viewer holding the back, forward, and reload controls, the current address shown as a link, a type action, and the take over and end session buttons. | PrivateBrowserViewerPage | [View](./main-0.png) |
| Remote page viewport | Large content area beneath the toolbar that fills the remaining page height and displays the remote browser page. | PrivateBrowserViewerPage | [View](./main-1.png) |
| Session status line | Single line of text beneath the viewport stating that the session is hidden on the device, the agent is driving, and the active task name. | PrivateBrowserViewerPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Icon button | Icon-only 32x32 buttons in the browser toolbar for Back, Forward, Reload, and Type. | Browser toolbar | reuse | IconButton | [View](./shared-0.png) |
| Text button | Text-only buttons in the browser toolbar for Take over (96x32) and End session (104x32). (Size variant: 107x34) (Style variant: End session [plain]) | Browser toolbar | reuse | TextButton | [View](./shared-1.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| privateBrowserSessionStore | Single state holder for the private browser session shown on this page. Holds the device name, the agent task label, which party controls the session (agent or user), the current page address, whether back and forward are available, and whether live updates are current or stale. Derives the hidden-session status text from these values. | PrivateBrowserViewerPage, Action row, Remote page, privateBrowserSessionEvents, remoteBrowserCommands, sessionControlController | NEW | new |
| privateBrowserSessionEvents | Data source that loads the initial session snapshot and subscribes to live updates for the current session, writing control owner, task label, page address, navigation availability, and status changes into the session store. Reconnects after a drop and marks the store stale while disconnected. | PrivateBrowserViewerPage | NEW | new |
| privateBrowserSessionApi | API client for private browser session operations: loading the session snapshot, sending back, forward, reload, and typed-text commands, requesting control takeover, and ending the session. Returns results and errors to its callers and holds no UI state. | privateBrowserSessionEvents, remoteBrowserCommands, sessionControlController | NEW | new |
| remoteBrowserCommands | Controller for the navigation and input commands sent to the remote browser from the action row: back, forward, reload, and typed text. Each command goes through the session API and reports failures back to the action row. | Action row | NEW | new |
| sessionControlController | Actions for the take over and end session controls. Take over asks the session API to hand control from the agent to the user and updates the control owner in the store. End session asks the session API to end the session and updates the session status in the store. Reports failures back to the action row. | Action row | NEW | new |
| remotePageUrlHelper | Helper that turns the session's current page address into display text and a safe link target. Only http and https addresses are used as link targets; any other value is shown as plain text. | Action row | NEW | new |
| remotePageEmbedSource | Data source for the opaque embedded remote page. Provides the embed source for the current session, tracks whether the embedded content is loading, loaded, or failed, and issues a fresh load when a reload is requested from the action row. | Remote page, remoteBrowserCommands | NEW | new |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/private-browser-viewer-page/Desktop.html | 1440x800 | [View](./artboard-0.png) |
| desktop | dark | designs/private-browser-viewer-page/Desktop.html | 1440x800 | [View](./artboard-0.dark.png) |
| tablet | light | — | — | not pictured: the approved design has no tablet artboard |
| tablet | dark | — | — | not pictured: the approved design has no tablet artboard |
| phone | light | designs/private-browser-viewer-page/Phone.html | 390x740 | [View](./artboard-1.png) |
| phone | dark | designs/private-browser-viewer-page/Phone.html | 390x740 | [View](./artboard-1.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| PrivateBrowserViewerPage | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | — | — | [View](./artboard-1.png) | [View](./artboard-1.dark.png) |
| Browser toolbar | [View](./main-0.png) | [View](./main-0.dark.png) | — | — | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| Remote page viewport | [View](./main-1.png) | [View](./main-1.dark.png) | — | — | [View](./main-1.phone.png) | [View](./main-1.phone.dark.png) |
| Session status line | [View](./main-2.png) | [View](./main-2.dark.png) | — | — | [View](./main-2.phone.png) | [View](./main-2.phone.dark.png) |
| Icon button | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| Text button | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |

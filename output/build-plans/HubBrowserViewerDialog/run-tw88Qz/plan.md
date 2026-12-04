Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubBrowserViewerDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubBrowserViewerDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubBrowserViewerDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Browser Viewer Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Embedded browser view | The main viewing area for the ask's web address. Its top row (e198) holds a small icon and an address display line above the embedded browser content. The content area (e207) holds a group of stacked placeholder bars of varying widths, with a one-row block at the bottom. Labeled "Embedded browser view of the ask's web address". | HubBrowserViewerDialog | [View](./main-0.png) |
| Agent question | A single-line paragraph (e215, about 440x24) showing the agent's question to the person. It sits above the reply composer in the same content block. | HubBrowserViewerDialog | [View](./main-1.png) |
| Reply composer | A multi-line text input (e216, about 440x96) labeled "Reply to the Chief of Staff", where the person types a reply. It sits below the agent question. | HubBrowserViewerDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Viewer title heading | Heading at the top of the dialog's top bar, showing the text "Browser viewer" (136x24). | HubBrowserViewerDialog | new | — | [View](./shared-0.png) |
| Close icon button | Icon-only action at the right of the top bar: a 32x32 control with a 16x16 close icon and the accessible label "Close". | HubBrowserViewerDialog | new | — | [View](./shared-1.png) |
| Card frame | Generic bordered or filled box that wraps a group of content, shown as the container for the embedded browser content and for the question and reply area. | Browser content frame, Question card | new | — | [View](./shared-2.png) |
| Browser content frame | Specific card built from the card frame, 472x432, that holds the embedded browser view's web address bar and page content, labeled as the embedded view of the ask's web address. | Embedded browser view | new | — | [View](./shared-3.png) |
| Question card | Specific card built from the card frame, 472x168, that holds the agent's question text and the reply text input beneath it. | Agent question, Reply composer | new | — | [View](./shared-4.png) |
| Reply text input | Multi-line text input, 440x96, with the accessible label "Reply to the Chief of Staff", where the person types a reply. | Reply composer | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Browser viewer ask source | Supplies the agent's question and the ask's web address for the open viewer, reading them through the signed-in account's bridge. | Agent question section, Embedded browser view | packages/hub/src/utils/browser-bridge/browserBridge.ts | exists |
| Embedded browser session | Opens and maintains the embedded browser showing the ask's web address. | Embedded browser view | packages/hub/src/services/networking-security/BrowserComputerService.ts | exists |
| Ask address helper | Pure helper that checks the ask's web address is a valid link and formats it for display above the embedded view. | Embedded browser view | NEW | new |
| Browser viewer dialog controller | Owns open and close state, the selected ask, the reply draft text and the send status for the viewer dialog. | Browser viewer dialog, Reply composer, Close control | NEW | new |
| Reply draft send action | Sends the reply typed for the Chief of Staff as an outgoing draft through the projects-sessions endpoint. | Reply composer | packages/hub/src/routes/(projects-sessions)/api/outgoing-drafts/+server.ts | exists |
| Browser request helper | Makes same-origin hub API requests with the existing session cookie for the viewer's reads and reply sends. | Browser viewer ask source, Reply draft send action | packages/hub/src/utils/browserApi.ts | exists |

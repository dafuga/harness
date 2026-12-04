Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | PrivateTakeoverDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | PrivateTakeoverDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | PrivateTakeoverDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Private Takeover Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Request summary | Shows the takeover request context: the site and computer it is for ("for openai.com on daniel-primary-mbp"), the request title "Rotate OpenAI key", and the account whose password is needed ("Password for Personal account" with a lock icon). | PrivateTakeoverDialog | [View](./main-0.png) |
| Privacy note | Shows a lock icon with the reassurance text "Nothing you type is recorded or logged; the agent sees only that the step finished." | PrivateTakeoverDialog | [View](./main-1.png) |
| Decision actions | Holds the two decision buttons: a "Not now" button to decline the request, and a "Take over with Touch ID" button with a Touch ID icon to approve the takeover. | PrivateTakeoverDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading element (h2, 512x24) that shows the text 'The agent needs you to enter a password' at the top of the dialog content. | PrivateTakeoverDialog | new | — | [View](./shared-0.png) |
| Card frame | Box (512x88) that groups the request title 'Rotate OpenAI key' and its detail row 'Password for Personal account'. Its bordered or filled styling is not specified in the inventory. | Request card | new | — | [View](./shared-1.png) |
| Request card | Specific card built from the card frame. It shows the 'Rotate OpenAI key' title and a detail row with an icon and the text 'Password for Personal account'. | Request summary | new | — | [View](./shared-2.png) |
| Not now button | Text-only button (88x40) labeled 'Not now' that dismisses the request. It is the secondary action in the decision row. | Decision actions | new | — | [View](./shared-3.png) |
| Touch ID button | Button (224x40) that shows an icon followed by the text 'Take over with Touch ID'. It is the primary action in the decision row. | Decision actions | new | — | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Pending takeover request store | Holds the agent's pending password-step request for one account and computer, and keeps it current while the agent waits for the user. | PrivateTakeoverDialog, Dialog open/close controller, Takeover decision action | NEW | new |
| Agent request feed | Delivers permitted agent requests, including takeover requests, to the signed-in browser on Web and native devices. | Pending takeover request store | packages/hub/src/utils/browser-bridge/browserBridge.ts | exists |
| Takeover API client | Sends takeover decisions to the hub API using the existing same-origin session cookie. | Takeover decision action | packages/hub/src/utils/browserApi.ts | exists |
| Device key for approval | Supplies the per-account, per-computer device key that identifies the Touch ID approval to the computer that asked for the password. | Takeover decision action | packages/hub/src/utils/networking-security/browserDeviceKeys.ts | exists |
| Secret input controller | Holds the typed password only in memory, never records or logs it, and clears it after submit, decline, or dismissal. | PrivateTakeoverDialog, Takeover decision action | NEW | new |
| Takeover decision action | Runs Touch ID approval and submits the takeover, or declines the request so the agent stops waiting. | PrivateTakeoverDialog | NEW | new |
| Dialog open/close controller | Opens the takeover dialog while a request is pending and closes it on Not now, completion, or expiry. | PrivateTakeoverDialog | NEW | new |

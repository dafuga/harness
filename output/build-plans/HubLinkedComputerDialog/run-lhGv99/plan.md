Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubLinkedComputerDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Linked Computer Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Linked computers list | Vertical list of linked computers on the dialog body, one row per linked computer. The approved design shows one row, Office Mac, which is online. Its data comes from the linked computers read source through the linked computers list store, and the section renders it. The dialog title is part of the shared dialog header and is not included here. | HubLinkedComputerDialog | [View](./main-0.png) |
| Linked computer row | One row for a linked computer. It shows a computer icon in a 40x40 tile, the computer name (Office Mac), and an online status with a small green dot and the label Online. The Linked computer row helper supplies the display name, online or offline state, and whether Connect is available. | HubLinkedComputerDialog | [View](./main-1.png) |
| Connect button | Reusable button that starts a connection to the linked computer in its row. Visible label is Connect, and its accessible label is Connect to Office Mac. Pressing it triggers the Connect to computer action. It is shown only when the computer is online, as reported by the row helper. | HubLinkedComputerDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading element with the visible text "Linked computers", sized 912x24, inside the linked computers list section. | Linked computers list | new | — | [View](./shared-0.png) |
| Computer list item | Repeated entry for one linked computer, sized 960x72. It contains an icon container (40x40 holding a 24x24 icon), the name "Office Mac", a status badge reading "Online", and a "Connect" text button. | Linked computers list | new | — | [View](./shared-1.png) |
| Status badge | Badge sized 72x24 showing an 8x8 status dot beside the visible text "Online". | Computer list item | new | — | [View](./shared-2.png) |
| Text button | Labeled button with the visible text "Connect", sized 88x32, with the accessible label "Connect to Office Mac". It shows no icon. | Connect button | new | — | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Linked computers read source | Reads the Home view of each online computer linked to the signed-in account and supplies the list of linked computers with their online state. | Linked computers list store, Linked computers section | packages/hub/src/services/networking-security/LinkedHomeService.ts | exists |
| Linked computers list store | Holds the reactive list of linked computers for the dialog, including loading state and the last complete snapshot, and shares it with the section. | Linked computers section | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Linked computer row helper | Pure helper that turns each linked computer record into a row view model: display name, online or offline state, and whether Connect is available. | Linked computers section | NEW | new |
| Connect to computer action | Starts a connection to the chosen online linked computer when the Connect button is pressed. | Connect button | packages/hub/src/services/networking-security/BrowserComputerService.ts | changes |
| Device key storage | Keeps one device key pair per account and computer in browser storage so a reconnect uses the same device identity. | Connect to computer action | packages/hub/src/utils/networking-security/browserDeviceKeys.ts | exists |
| Linked computers dialog controller | Controls the open and closed state of the linked computers dialog and resets its transient state on close. | Linked computers section | NEW | new |

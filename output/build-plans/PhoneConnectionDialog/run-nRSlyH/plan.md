Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | PhoneConnectionDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | PhoneConnectionDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | PhoneConnectionDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Phone Connection Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Connection details | The Details section (e50) in the dialog body. It holds the status line (e51) with an awake indicator dot (e52/e53) and the text "Computer awake · works while its screen is locked". Below it is the summary line (e55), "2 projects · Plan and Change allowed". A definition list (e56) follows with two repeated label/value rows (e57, e60): "This phone:" with "Priya's iPhone", and "Key" with the grouped hex fingerprint "4f2a 91c0 7b3e 58de 0a9c 2f17 d4b8 6e31". | PhoneConnectionDialog | [View](./main-0.png) |
| Connection actions | The footer (e63) at the bottom of the dialog content. It holds two buttons: a "Disconnect" button (e64, 112x40) and a "Sign out" button (e65, 80x40). Both are page actions that end the phone's link to the computer or the signed-in browser session. | PhoneConnectionDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Details list | Definition list (dl) on the Details section that holds the connection facts as stacked label and value rows. It shows two rows: 'This phone:' with 'Priya's iPhone', and 'Key' with the key value 4f2a 91c0 7b3e 58de 0a9c 2f17 d4b8 6e31. It has no controls. | Connection details | new | — | [View](./shared-0.png) |
| Details row | One repeated row inside the Details list. Each row wraps one label and value pair, and the list shows two of them, one for the phone name and one for the key. | Details list | new | — | [View](./shared-1.png) |
| Label value pair | A text label (dt) paired with its value (dd). The label shows 'This phone:' or 'Key', and the value shows 'Priya's iPhone' or the key string. Both are plain text with no controls. | Details row | new | — | [View](./shared-2.png) |
| Close icon button | Icon-only button labeled Close in the dialog's top bar. It shows a single 16x16 icon and has no visible text. | PhoneConnectionDialog | new | — | [View](./shared-3.png) |
| Disconnect button | Labeled action button with the visible text 'Disconnect', placed in the Connection actions footer. | Connection actions | new | — | [View](./shared-4.png) |
| Sign out button | Labeled action button with the visible text 'Sign out', placed in the Connection actions footer next to Disconnect. | Connection actions | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Linked computer connection reader | Reads this phone's connection to its linked computer: whether the computer is awake, how many projects it can reach, and the granted access level. Shared by the dialog's status line and details. | PhoneConnectionDialog | packages/hub/src/components/projects-sessions/hubHomeReads.ts | changes |
| Connection summary formatter | Pure helper that turns the awake state, project count and access level into the one-line summary shown under the title. | PhoneConnectionDialog | NEW | new |
| Device key fingerprint helper | Reads this phone's device key from browser storage and formats it into grouped hex segments for display. | PhoneConnectionDialog | packages/hub/src/utils/networking-security/browserDeviceKeys.ts | changes |
| Disconnect and sign-out actions | Mutation actions that remove this phone's link to the computer and end the signed-in browser session, each reporting pending and failure state back to the dialog. | PhoneConnectionDialog | NEW | new |
| Connection dialog open/close controller | Owns the dialog's open and closed state, closes it on success or Escape, and guards against closing while a disconnect or sign-out is in flight. | PhoneConnectionDialog | NEW | new |

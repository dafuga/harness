Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | NewDeviceAccessDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | NewDeviceAccessDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| New Device Access Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Request details | Definition list of the pending new-device request with four label-value rows: Account (Personal account), Name it gave itself (harbor-mbp-2), Platform (macOS 26.1, MacBook Pro), and Requested (23:58 from Lisbon, PT). Each row is a repeated dt/dd pair inside one list group. | NewDeviceAccessDialog | [View](./main-0.png) |
| Approval code entry | Section under the heading-free 'Code' label containing a text input for the code shown on the new device, with a helper line below it: 'Only approve if you just signed in on that device.' | NewDeviceAccessDialog | [View](./main-1.png) |
| Approval actions | Contiguous footer button group with a Deny button on the left and a wide primary Confirm with Touch ID button on the right, which includes a leading icon and label. | NewDeviceAccessDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Details list | Labeled list (accessible name "Account and device details") that groups the request's account, device name, platform, and requested time as label and value entries. | Request details | new | — | [View](./shared-0.png) |
| Detail row | Repeated row inside the details list, one per item. Each row holds a single label and its value. | Details list | new | — | [View](./shared-1.png) |
| Label value pair | A label followed by its value, such as "Account" with "Personal account" or "Platform" with "macOS 26.1, MacBook Pro". | Detail row | new | — | [View](./shared-2.png) |
| Approval code input | Text input for the approval code, with the placeholder "Type the code shown on the new device" and a fixed-height field. | Approval code entry | new | — | [View](./shared-3.png) |
| Deny button | Text button labeled "Deny" that declines the request. | Approval actions | new | — | [View](./shared-4.png) |
| Touch ID confirm button | Wide button showing a fingerprint icon and the label "Confirm with Touch ID" to approve the request. | Approval actions | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| New device request API | Reads the pending new-device access request for the signed-in account (account, device name, platform, and request time) through the browser auth API client. | NewDeviceAccessDialog | packages/hub/src/utils/accounts-access/browserAuth.ts | changes |
| Device access approve and deny actions | Mutation actions that confirm the new device after biometric confirmation, or deny it, and report the outcome back to the dialog. | NewDeviceAccessDialog | NEW | new |
| Approval code validation helper | Normalizes the typed code shown on the new device and decides whether the code is complete enough to enable confirmation. | NewDeviceAccessDialog | NEW | new |
| Device request formatting helper | Formats the account, device name, platform, and requested time with its origin location for the details list. | NewDeviceAccessDialog | NEW | new |
| Access dialog open and code-entry controller | Holds dialog open state, the typed code, submitting and error state, and closes the dialog after approve, deny, or dismissal. | NewDeviceAccessDialog | NEW | new |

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
| Request display inputs | Receive open state, account label, device name, platform, requested-at display, confirmation method (Touch ID or Face ID) and busy/error state from the host. | NewDeviceAccessDialog | NEW | new |
| Code entry and dialog events | Keep entered code in transient dialog state. Emit onConfirm(enteredCode), onDeny and onDismiss. Clear entry on dismissal. The host owns biometric confirmation, approval transport and enrollment. | NewDeviceAccessDialog | NEW | new |
| Synthetic visual fixture | Use deterministic local request data and in-memory event handlers. Exercise confirm, deny, dismissal and failure without biometric prompts, network, credentials or provider calls. Keep the fixture out of production entry points. | NewDeviceAccessDialog | NEW | new |

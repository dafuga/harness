Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | VaultRequestReviewDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | VaultRequestReviewDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | VaultRequestReviewDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Request Review Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Request details | The 'Request' heading (e41) and the request's label-value rows in e42: Broker Atlas-Mac, Service github.com, Action Sign in, Account daniel@github with the note 'Comes from the vault item GitHub.', Tracker item TRK-2041, and Session s-7f3a. Below the rows are the request description 'Push the design branch for Harness UI Work' (e62) and the note 'Verification code only · No password is sent' (e63). | VaultRequestReviewDialog | [View](./main-0.png) |
| Time left | Bottom row of the request block (e64) with the 'Time left' label (e65) and the countdown value '42s' (e66). | VaultRequestReviewDialog | [View](./main-1.png) |
| Session key fingerprint | The 'Session key fingerprint' heading (e68) and its fingerprint value 'SHA256:4f:9a:1c:7e:22:b0' (e69). | VaultRequestReviewDialog | [View](./main-2.png) |
| Command details | The 'Command details' disclosure button (e70, with chevron icon e71) and the expanded command list (e73). The list shows git, push, origin, and design/j8xn9q-missing-screens, plus the Directory /home/harness/projects/harness and Linux UID 1001 (e78-e84). | VaultRequestReviewDialog | [View](./main-3.png) |
| Required verification code | The 'Required verification code' heading (e86) and the one-time code text input (e87) with the 'One-time code' placeholder. | VaultRequestReviewDialog | [View](./main-4.png) |
| Approval actions | The bottom action row (e88) with the full-width 'Approve with Touch ID' button (e89, with icon e90) and the 'Deny' button (e92). | VaultRequestReviewDialog | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Close icon button | Icon-only 40x40 button labeled Close in the dialog top bar, showing a 16x16 svg glyph and no visible text. | VaultRequestReviewDialog | new | — | [View](./shared-0.png) |
| Section heading | Level-2 heading that opens a content group: Request, Session key fingerprint, or Required verification code. Each is a single line of text at about 632x16. | Request details, Session key fingerprint, Required verification code | new | — | [View](./shared-1.png) |
| Detail list | Settings-style list of label and value rows stacked inside the Request details area, 632x144, showing Broker, Service, Action, Account, Tracker item, and Session. | Request details | new | — | [View](./shared-2.png) |
| Detail list row | Repeated 304-wide row in the Detail list that pairs one label with its value. Some rows add a helper caption under the value, such as the Account row's note about the GitHub vault item. | Detail list | new | — | [View](./shared-3.png) |
| Label-value pair | Two-part unit with a small label above or beside a value, such as Broker and Atlas-Mac, Time left and 42s, or Directory and /home/harness/projects/harness. | Detail list row, Time left, Command details | new | — | [View](./shared-4.png) |
| Command panel button | Button labeled Command details at 632x40 with a 16x16 svg icon. It sits under the session fingerprint and opens the command panel. | Session key fingerprint | new | — | [View](./shared-5.png) |
| Command line list | Stacked list of four command text lines (git, push, origin, design/j8xn9q-missing-screens) at 608 wide, shown in the Command details area. | Command details | new | — | [View](./shared-6.png) |
| Verification code input | Single-line text input at 632x48 with the placeholder One-time code, placed under the Required verification code heading. | Required verification code | new | — | [View](./shared-7.png) |
| Approve button | Primary full-width button at 544x48 labeled Approve with Touch ID, with a 16x16 svg icon before the text. | Approval actions | new | — | [View](./shared-8.png) |
| Deny button | Secondary button at 80x48 labeled Deny, placed beside the Approve button in the approval row. | Approval actions | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Vault request API client | Fetches the pending vault request for review and submits the approve or deny decision over the signed-in browser's same-origin session. | VaultRequestReviewDialog request details, Approve and deny actions | packages/hub/src/utils/browserApi.ts | changes |
| Pending vault request store | Holds the vault request under review, its loading and error state, and the latest refreshed copy of its details. | VaultRequestReviewDialog request details, Approval form | NEW | new |
| Request detail formatter | Pure helper that groups request fields into broker, service, account, tracker, and session rows and formats the key fingerprint, directory, and Linux UID for display. | VaultRequestReviewDialog request details, Command details disclosure | NEW | new |
| Request expiry countdown | Controller that counts down the seconds left on the request and marks it expired, which disables approval when time runs out. | VaultRequestReviewDialog time left, Approval form | NEW | new |
| Approval form state | Controller for the one-time verification code: validates entry, tracks whether approval is allowed, and toggles the command details disclosure. | Required verification code section, Command details disclosure, Approve and deny actions | NEW | new |
| Approve and deny actions | Mutation actions that approve the request with Touch ID or a verification code, or deny it, and report success, failure, or expiry back to the dialog. | VaultRequestReviewDialog approval buttons | NEW | new |

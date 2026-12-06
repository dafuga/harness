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
| Request details section | Top request card: the 'Request' heading (e41); six repeated label/value items grouped together (e42–e61): Broker Atlas-Mac, Service github.com, Action Sign in, Account daniel@github (note: "Comes from the vault item 'GitHub'."), Tracker item TRK-2041, and Session s-7f3a; then the request summary 'Push the design branch for Harness UI Work' (e62) and the note 'Verification code only · No password is sent' (e63). | VaultRequestReviewDialog | [View](./main-0.png) |
| Time left indicator | Row labeled 'Time left' with the countdown value '42s' (e64–e66) at the end of the request card. | VaultRequestReviewDialog | [View](./main-1.png) |
| Session key fingerprint section | Heading 'Session key fingerprint' (e68) followed by the fingerprint value 'SHA256:4f:9a:1c:7e:22:b0' (e69). | VaultRequestReviewDialog | [View](./main-2.png) |
| Command details disclosure | Button labeled 'Command details' with an icon (e70–e71), with the command details list beneath it (e73–e84): the repeated command lines 'git', 'push', 'origin' and 'design/j8xn9q-missing-screens' (e74–e77), then the Directory '/home/harness/projects/harness' and Linux UID '1001' items (e78–e84). | VaultRequestReviewDialog | [View](./main-3.png) |
| Verification code section | Heading 'Required verification code' (e86) followed by one text input with the accessible label 'One-time code' (e87). | VaultRequestReviewDialog | [View](./main-4.png) |
| Approve with Touch ID button | Wide button labeled 'Approve with Touch ID' with an icon (e89–e90), in the action row (e88) before the Deny button. | VaultRequestReviewDialog | [View](./main-5.png) |
| Deny button | Button labeled 'Deny' (e92), in the same action row (e88) after the Approve with Touch ID button. | VaultRequestReviewDialog | [View](./main-6.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Details list | List of the request's label and value pairs: Broker, Service, Action, Account, Tracker item and Session. | Request details section | reuse | DetailsList | [View](./shared-0.png) |
| Label and value pair | Label text with its value text. Shown for each request detail, for the Time left label with its 42s value, and for the Directory and Linux UID values in the command details. The Account pair also shows an extra caption line. | Details list, Time left indicator, Command details disclosure | reuse | LabelValuePair | [View](./shared-1.png) |
| Action button | Button with a text label, covering primary, secondary and plain variants. Shown as the primary 'Approve with Touch ID' action with an icon, the 'Deny' action with text only, and the plain 'Command details' disclosure with an icon that expands the command details. (Size variants: 630x39, 541x44) (Style variants: Command details [bg:rgb(242, 245, 250);fg:rgb(13, 26, 38);border:rgb(212, 218, 227)], Approve with Touch ID [bg:rgb(243, 195, 59);fg:rgb(13, 26, 38);border:rgb(226, 194, 98)]) | Approve with Touch ID button, Deny button, Command details disclosure | reuse | TextButton | [View](./shared-2.png) |
| Text input | Text field labeled 'One-time code' in the verification code section. It shows no entered text in the design. | Verification code section | reuse | TextInput | [View](./shared-3.png) |
| VaultRequestReviewDialog button | The button inside VaultRequestReviewDialog, reading "Close". | VaultRequestReviewDialog | reuse | IconOnlyCloseButton | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Vault request store / API | Fetches the pending vault sign-in request for the signed-in account, keeps its last complete snapshot of details, key fingerprint, command and expiry, and reloads it when the request changes. | Request details section, Session key fingerprint section, Command details disclosure, Time left indicator, Approve with Touch ID button, Deny button | NEW | new |
| Browser request helper | Sends the signed-in browser's calls to the hub API with the existing same-origin session cookie, for loading the request and submitting its approval or denial. | Vault request store / API, Approval action | packages/hub/src/utils/browserApi.ts | exists |
| Live pending request source | Delivers updates to vault sign-in requests for the signed-in account on Web, so the store reflects changes while the review dialog is open. | Vault request store / API | packages/hub/src/utils/browser-bridge/browserBridge.ts | changes |
| Approval action | Submits approval of the pending request with the entered verification code once biometric confirmation succeeds, submits denial, and reports pending, approved, denied and failed outcomes to the dialog. | Approve with Touch ID button, Deny button, Verification code section | NEW | new |
| Request expiry countdown controller | Counts the seconds left from the request's expiry, marks the request expired when time runs out, and disables approval from that point on. | Time left indicator, Approve with Touch ID button | NEW | new |
| Review dialog state controller | Holds the review dialog's open state, whether command details are expanded, and the in-progress verification code entry, and resets them when a different request loads. | Command details disclosure, Verification code section, Dialog open and close handling | NEW | new |
| Verification code check helper | Pure helper that normalizes the one-time code as it is typed and reports whether the code is complete enough to enable approval. | Verification code section, Approve with Touch ID button | NEW | new |
| Request display formatter | Pure helper that formats the session key fingerprint for display, joins the command parts into the displayed command text, and formats remaining seconds as countdown text. | Session key fingerprint section, Command details disclosure, Time left indicator | NEW | new |

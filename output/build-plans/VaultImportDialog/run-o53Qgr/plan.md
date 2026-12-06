Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Import Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Import details | Heading 'Import' followed by four request rows: Broker 'Studio Mac', Source 'Grok Bot', Entries '1', and Time left '42s'. Each row shows a label and its value. | VaultImportDialog | [View](./main-1.png) |
| Services | Heading 'Services' followed by one row with the label 'Service name' and the value 'example.com'. | VaultImportDialog | [View](./main-2.png) |
| Decision actions | Two full-width buttons stacked vertically: 'Import with Face ID' and 'Deny'. | VaultImportDialog | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Dialog frame | 520px-wide modal section for the password import request that holds the dialog header and body. | VaultImportDialog | reuse | DialogFrame | [View](./shared-0.png) |
| Page header | Top row of the dialog with the request title and close control; adapted from the page header because no mark or extra actions appear. | VaultImportDialog | adapt | PageHeader | [View](./shared-1.png) |
| Close icon button | 32px icon-only button with the accessible label Close in the dialog header; no visible text. | VaultImportDialog | reuse | IconOnlyCloseButton | [View](./shared-3.png) |
| Details list | Stack of detail rows: four rows under Import details and one row under Services. | Import details, Services | reuse | DetailsList | [View](./shared-5.png) |
| Detail row | Repeated 40px row showing one label and its value, such as Broker and Studio Mac. | Import details, Services | reuse | DetailRow | [View](./shared-6.png) |
| Label value pair | Label text and value text inside each detail row, such as Time left and 42s. | Import details, Services | reuse | LabelValuePair | [View](./shared-7.png) |
| Confirm import button | Full-width 48px button labeled Import with Face ID that approves the import; adapted from the answer confirm button for import approval. Also covers "Deny". (Style variant: Deny [bg:rgb(250, 252, 254);fg:rgb(161, 24, 31);border:rgb(232, 160, 163)]) | Decision actions | adapt | ConfirmAnswerButton | [View](./shared-8.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| VaultImportRequestStore | Holds the state of the pending vault import request shown in this dialog, including the request identifier, requesting broker, source, entry count, expiry time, and the services being requested. Also tracks load status, whether an approve or deny decision is in flight, and any error, and exposes these values to the dialog sections and actions. | VaultImportDialog, import summary section, services section, VaultImportDecisionActions, VaultImportDialogController | NEW | new |
| VaultImportRequestApiClient | API client for vault import requests. Loads the pending request details by its identifier and submits the approve or deny decision for that request. Returns normalized request data and decision results, and reports missing, expired, or failed requests in a form the store and actions can handle. | VaultImportRequestStore, VaultImportDecisionActions | NEW | new |
| VaultImportDecisionActions | Actions for the two decisions on the pending request. Approve first runs the biometric confirmation and submits the approval only after the user confirms. Deny submits the denial directly. Both mark the decision as in flight in the store and record any failure so the dialog can reflect the outcome. | approve button, deny button | NEW | new |
| BiometricApprovalPrompt | Helper that runs the device biometric confirmation required before an approval is submitted. Resolves with confirmed, cancelled, or unavailable so the approve action proceeds only when the user has confirmed. | VaultImportDecisionActions | NEW | new |
| ImportRequestCountdown | Helper that computes the time remaining until the pending request expires from its expiry time, updates as time passes, exposes the remaining time as whole seconds for display, and signals when it reaches zero. | import summary section, VaultImportDialogController | NEW | new |
| VaultImportDialogController | Controls the dialog lifecycle: opens the dialog for a given request, closes it when the close button is used without submitting a decision, closes it when the countdown reaches zero, and clears the request state in the store on close. | VaultImportDialog, close button | NEW | new |

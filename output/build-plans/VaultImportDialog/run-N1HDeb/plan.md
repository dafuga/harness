Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Import Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Import section | Block (472x192) with an "Import" heading above four stacked label and value rows: Broker "Studio Mac", Source "Grok Bot", Entries "1", and Time left "42s". | VaultImportDialog | [View](./main-1.png) |
| Services section | Block (472x64) with a "Services" heading above one label and value row: Service name "example.com". | VaultImportDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Dialog frame | Dialog panel about 520 by 800 that holds the password import request header, the Import and Services sections, and the decision buttons. | VaultImportDialog | reuse | DialogFrame | [View](./shared-0.png) |
| Page header | Header bar at the top of the dialog, about 520 by 72, holding the request title and the close control. | VaultImportDialog | adapt | PageHeader | [View](./shared-1.png) |
| Icon only close button | About 32 by 32 icon only control with a 16 px close glyph and the accessible label Close. | Page header | reuse | IconOnlyCloseButton | [View](./shared-3.png) |
| Details list | Stacked list that groups detail rows under a section heading. The Import list holds four rows and the Services list holds one. | Import section, Services section | reuse | DetailsList | [View](./shared-5.png) |
| Detail row | Row about 472 by 40 showing one detail as a label and a value, for example Broker with Studio Mac or Service name with example.com. | Import section, Services section | reuse | DetailRow | [View](./shared-6.png) |
| Label value pair | Label text and value text shown together inside each detail row. | Import section, Services section | reuse | LabelValuePair | [View](./shared-7.png) |
| Action button | Full width button about 472 by 48 labeled Import with Face ID that confirms the password import. Also covers "Deny". (Style variant: Deny [bg:rgb(250, 252, 254);fg:rgb(161, 24, 31);border:rgb(232, 160, 163)]) | Dialog frame | adapt | ConfirmAnswerButton | [View](./shared-8.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| password import request store | Holds the pending password import request details shown in the dialog, including its expiry time and covered services, and the request's current status. | VaultImportDialog, VaultImportDialog import section, VaultImportDialog services section, VaultImportDialog decision buttons | NEW | new |
| password import request API client | Loads the pending password import request for the dialog and submits the approve or deny decision for that request. | password import decision actions, vault import dialog controller | NEW | new |
| import request countdown | Calculates the seconds left before the pending import request expires from its expiry time and signals when time runs out. | VaultImportDialog import section, vault import dialog controller | NEW | new |
| biometric verification client | Requests biometric user verification from the device before an import is approved and reports whether the verification succeeded or was cancelled. | password import decision actions | NEW | new |
| password import decision actions | Approve runs biometric verification before submitting the decision; deny submits the decision directly. Both paths record the outcome in the request store. | VaultImportDialog Import with Face ID button, VaultImportDialog Deny button | NEW | new |
| vault import dialog controller | Opens the dialog for a given password import request, closes it on dismiss, on a completed decision, or when the request expires, and keeps the store, countdown, and decision actions in sync. | VaultImportDialog, VaultImportDialog Close button | NEW | new |

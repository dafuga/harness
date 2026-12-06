Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Add Login Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Header | Dialog title 'Add login' and an icon-only Close button with the accessible label 'Close'. | VaultAddLoginDialog | [View](./main-0.png) |
| Login details | 'Login' heading, the line 'Add a login for npm', and three label-and-value rows: Site 'npmjs.com', Computer 'Studio Mac', and Time left '45s'. | VaultAddLoginDialog | [View](./main-1.png) |
| Action buttons | Three full-width buttons, each with an icon: 'Review with Face ID', 'Add with Face ID', and 'Deny'. | VaultAddLoginDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Dialog surface | The whole VaultAddLoginDialog panel. It contains the Add login header with a close icon button, the Login card, and the group of action buttons. | VaultAddLoginDialog | reuse | DialogFrame | [View](./shared-0.png) |
| Icon button | Icon-only button in the dialog header. It shows a small close icon with no visible text and has the accessible label Close. | Header | adapt | IconOnlyCloseButton | [View](./shared-1.png) |
| Card frame | Box that groups a block of content. It is the generic container that the Login card is built from. | Login card | reuse | CardFrame | [View](./shared-2.png) |
| Login card | Card that holds the Login heading, the line Add a login for npm, and label and value pairs for Site (npmjs.com), Computer (Studio Mac) and Time left (45s). | Login details | new | — | [View](./shared-3.png) |
| Label and value pair | A short label paired with its value. The dialog uses it for Site with npmjs.com, Computer with Studio Mac, and Time left with 45s. | Login card | reuse | LabelValuePair | [View](./shared-4.png) |
| Action button | Button with a text label and a small icon, covering primary, secondary and plain variants. The dialog shows Review with Face ID, Add with Face ID and Deny. (Style variants: Add with Face ID [bg:rgb(250, 252, 254);fg:rgb(26, 35, 48);border:rgb(207, 214, 224)], Deny [bg:rgb(246, 217, 220);fg:rgb(163, 34, 46);border:rgb(246, 217, 220)]) | Action buttons | adapt | LabeledIconButton | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Vault add-login request store / API | Loads the pending add-login request (target site, requesting computer, expiry time) and holds its status (pending, expired, approved, denied). Also the vault endpoint client that submits approve and deny decisions. | VaultAddLoginDialog, Add login: phone | NEW | new |
| Request expiry countdown helper | Pure helper that converts the request's expiry time into seconds remaining, formats the short countdown text, and reports when the request has expired. Holds no state. | VaultAddLoginDialog, Add login: phone | NEW | new |
| Biometric confirmation gate | Asks the device for a biometric confirmation before the approve and review actions run. Resolves to confirmed, cancelled, or unavailable so the caller can stop without changing the request. | VaultAddLoginDialog approve and review actions, Add login: phone approve and review actions | NEW | new |
| Add-login decision actions | Mutation actions for the request. Approve runs after biometric confirmation and submits through the API client. Deny submits a rejection with no biometric gate. Review runs after biometric confirmation and hands off to the review step. Each action sets an in-flight flag and reports failures to the controller. | VaultAddLoginDialog decision buttons, Add login: phone decision buttons | NEW | new |
| Add-login dialog controller | Owns the dialog's open and closed state. The Close control dismisses without deciding. Decision actions are disabled while one is in flight or once the countdown reaches zero. A resolved request ends the open state. | VaultAddLoginDialog, Add login: phone | NEW | new |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Add Login Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Header | Dialog header with the 'Add login' heading and a Close button. Elements e2–e5. | VaultAddLoginDialog | [View](./main-0.png) |
| Login details | The 'Login' heading, the summary 'Add a login for npm', and three label-and-value rows: Site 'npmjs.com', Computer 'Studio Mac', and Time left '45s'. Elements e8–e20. | VaultAddLoginDialog | [View](./main-1.png) |
| Actions | Three buttons, each with an icon and label: 'Review with Face ID', 'Add with Face ID', and 'Deny'. Elements e21–e29. | VaultAddLoginDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Dialog frame | Root container of the add login dialog that holds the header, login details block and action area. | VaultAddLoginDialog | reuse | DialogFrame | [View](./shared-0.png) |
| Close icon button | Icon-only close control with the accessible label 'Close' in the dialog header. | Header | reuse | IconOnlyCloseButton | [View](./shared-2.png) |
| Card frame | Card container for the login details, holding the 'Add a login for npm' title and the detail rows. | Login details | reuse | CardFrame | [View](./shared-3.png) |
| Detail row | Repeated row showing one label and its value (Site, Computer, Time left). | Login details | reuse | DetailRow | [View](./shared-5.png) |
| Label value pair | Label and value text inside each detail row, such as Site and npmjs.com. | Detail row | reuse | LabelValuePair | [View](./shared-6.png) |
| Action button | Full-width action button with a leading icon and a text label. Shared by 'Review with Face ID' and 'Add with Face ID'. Also covers "Deny". (Style variants: Deny [bg:rgb(246, 217, 220);fg:rgb(163, 34, 46);border:rgb(246, 217, 220)], Add with Face ID [bg:rgb(250, 252, 254);fg:rgb(26, 35, 48);border:rgb(207, 214, 224)]) | Actions | reuse | DenyButton | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Login request store | Holds the pending login request shown in this dialog: the login name, site, requesting computer name, expiry time, current status (pending, deciding, approved, denied, or expired), and any error from the last decision. | VaultAddLoginDialog, Login request action controller | NEW | new |
| Login request API client | Fetches the details of the pending login request by its identifier and submits the add and deny decisions for it, returning the resulting status or a failure the store can show. | Login request store, Login request action controller | NEW | new |
| Request expiry countdown | Works out the seconds left until the pending login request expires and counts down once per second. When the time reaches zero, it tells the store the request has expired so the decision actions stop being available. | VaultAddLoginDialog | NEW | new |
| Biometric verification helper | Asks the user for Face ID verification before a review or add decision goes ahead. Reports whether the user verified, cancelled, or the check failed, so the controller can continue or stop without sending a decision. | Login request action controller | NEW | new |
| Login request action controller | Handles the review, add, deny, and close actions for the login request. Runs Face ID verification before review and add, sends the add and deny decisions through the API client, updates the store with progress and results, opens the review step after verification, and closes the dialog without a decision when it is dismissed. | VaultAddLoginDialog | NEW | new |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/vault-add-login-dialog/Desktop.html | 1440x800 | [View](./artboard-0.png) |
| desktop | dark | designs/vault-add-login-dialog/Desktop.html | 1440x800 | [View](./artboard-0.dark.png) |
| tablet | light | — | — | not pictured: the approved design has no tablet artboard |
| tablet | dark | — | — | not pictured: the approved design has no tablet artboard |
| phone | light | designs/vault-add-login-dialog/Phone.html | 390x760 | [View](./artboard-1.png) |
| phone | dark | designs/vault-add-login-dialog/Phone.html | 390x760 | [View](./artboard-1.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| VaultAddLoginDialog | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | — | — | [View](./artboard-1.png) | [View](./artboard-1.dark.png) |
| Header | [View](./main-0.png) | [View](./main-0.dark.png) | — | — | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| Login details | [View](./main-1.png) | [View](./main-1.dark.png) | — | — | [View](./main-1.phone.png) | [View](./main-1.phone.dark.png) |
| Actions | [View](./main-2.png) | [View](./main-2.dark.png) | — | — | [View](./main-2.phone.png) | [View](./main-2.phone.dark.png) |
| Dialog frame | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| Close icon button | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| Card frame | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| Detail row | [View](./shared-5.png) | [View](./shared-5.dark.png) | — | — | — | — |
| Label value pair | [View](./shared-6.png) | [View](./shared-6.dark.png) | — | — | — | — |
| Action button | [View](./shared-7.png) | [View](./shared-7.dark.png) | — | — | — | — |

Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | VaultAddLoginDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | VaultAddLoginDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Add Login Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Login details | Heading and summary rows showing the requested login title, the site (npmjs.com) and the computer (Studio Mac) from the pending request. | VaultAddLoginDialog | [View](./main-0.png) |
| Time left | Countdown row showing the remaining time before the login request expires (45s in the design). | VaultAddLoginDialog | [View](./main-1.png) |
| Face ID action buttons | Group of three full-width approval buttons: Review with Face ID, Add with Face ID, and Deny, each with an icon. | VaultAddLoginDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Bordered rounded box with a white fill and thin grey outline. It holds the title 'Add a login for npm' and the divided detail rows. Nothing sits outside its border. | Login details | new | — | [View](./shared-0.png) |
| Section heading | Small, muted, uppercase text heading 'Login' placed above the card frame, outside its border. | Login details | new | — | [View](./shared-1.png) |
| Detail list | Vertical stack of label and value rows separated by thin divider lines, shown inside the card frame. It contains the Site, Computer and Time left rows. | Login details | new | — | [View](./shared-2.png) |
| Label value pair | One row with a muted grey label on the left and a bold dark value on the right, as in 'Site' and 'npmjs.com'. The Time left row uses the same label styling with a badge as its value. | Login details, Time left | new | — | [View](./shared-3.png) |
| Countdown badge | Small pill-shaped badge with a pale amber fill, thin amber border and bold amber text showing the remaining time '45s'. | Time left | new | — | [View](./shared-4.png) |
| Close icon button | Icon-only button with a thin border and rounded corners that shows an X glyph. It sits in the top bar of the dialog. | VaultAddLoginDialog | new | — | [View](./shared-5.png) |
| Face ID review button | Full-width button with a pale amber fill, amber border and amber bold text 'Review with Face ID', with a face-scan icon before the label. | Face ID action buttons | new | — | [View](./shared-6.png) |
| Face ID add button | Button with a white fill, thin grey border, dark bold text 'Add with Face ID', and a check-mark icon before the label. | Face ID action buttons | new | — | [View](./shared-7.png) |
| Deny button | Button with a pale red fill, no visible border, dark red bold text 'Deny', and a ban-circle icon before the label. | Face ID action buttons | new | — | [View](./shared-8.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Vault login request API | Calls the hub endpoint that reads the pending login request for the signed-in account and sends the Face ID review, approve and deny results back. | Login details section, Review with Face ID button, Add with Face ID button, Deny button | packages/hub/src/utils/browserApi.ts | changes |
| Login request store | Reactive store holding the pending login request snapshot (site, computer, expiry) and refreshing it while the dialog is open. | Login details section, Time left display | NEW | new |
| Approval countdown controller | Derives remaining seconds from the request expiry and disables approval actions when time runs out. | Time left display, Face ID action buttons | NEW | new |
| Face ID approval actions | Runs the review, add-with-Face-ID and deny mutations with pending and error states through the API client. | Review with Face ID button, Add with Face ID button, Deny button | NEW | new |
| Native login request explainer | Explains the login a native device is requesting before approval, including the site and computer named in the request. | Login details section | packages/hub/src/components/shared-primitives/native-approval/nativeScope.ts | changes |
| Add-login dialog open/close controller | Tracks dialog open state and closes it from the Close button, after an approval, or after a denial. | Close button | NEW | new |

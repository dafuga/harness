Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubViewSpecDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubViewSpecDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubViewSpecDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub View Spec Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Spec body | The notification-service spec heading and its one-paragraph summary: a session that needs a decision sends one push to the owner's phone, carrying an item id and never message text. | HubViewSpecDialog | [View](./main-0.png) |
| Flow | Heading and a horizontal flow diagram showing the path Session to Queue to Sender to Phone, with an arrow between each step. | HubViewSpecDialog | [View](./main-1.png) |
| Delivery rules | Heading and a table of delivery rules. Each row pairs a case and behaviour with a retry policy: New question (one push per open question, 3 tries), Answered (pending push is cancelled, no retry), and Phone offline (held by the platform for 24h, retried by the platform). | HubViewSpecDialog | [View](./main-2.png) |
| Cost | Heading and a short note that the spec runs within the free tier at the expected volume of under 200 pushes a day. | HubViewSpecDialog | [View](./main-3.png) |
| Out of scope | Heading and a bulleted list of items excluded from this spec: Email and SMS, and Quiet hours. | HubViewSpecDialog | [View](./main-4.png) |
| Decision panel | Heading and question asking whether the spec should be approved before the build starts, followed by the stacked list of decision options. | HubViewSpecDialog | [View](./main-5.png) |
| Decision option | Reusable selectable option button with a bold action label and a supporting description line. Used four times in the decision panel: Approve and start the build (marked Recommended), Approve without Android, Ask for changes, and Other… (write your own answer). | HubViewSpecDialog | [View](./main-6.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Bordered or filled box that groups content. Visible as the outer box around the Spec body (584x560), the Delivery rules box (528x152) and the Decision question card (464x408). | Spec body, Delivery rules, Decision question card | new | — | [View](./shared-0.png) |
| Decision question card | Specific card built from the card frame. Holds the Your decision heading, the question 'Approve this spec before the build starts?' and the four decision answer buttons (464x408). | Decision panel | new | — | [View](./shared-1.png) |
| Section heading | Heading text that titles a block. Shown as h3 for Notification service and Your decision, and as h4 for Flow, Delivery rules, Cost and Out of scope. | Spec body, Decision panel | new | — | [View](./shared-2.png) |
| Flow step chip | Small labeled box, 104x40, with one step name each: Session, Queue, Sender, Phone. The four chips are linked by arrow icons inside the Flow diagram. | Flow | new | — | [View](./shared-3.png) |
| Rules table | Grid of text cells with four rows of three cells, separated by / markers. The first row reads Case, Behaviour, Retry. The following rows show values such as New question, One push per open question, 3 tries. | Delivery rules | new | — | [View](./shared-4.png) |
| Exclusion list | Bulleted list (ul), 528x40, of two items: Email and SMS, and Quiet hours. | Out of scope | new | — | [View](./shared-5.png) |
| Exclusion list row | Single list item (li) inside the exclusion list, each 512x24, showing one excluded item such as Email and SMS or Quiet hours. | Exclusion list | new | — | [View](./shared-6.png) |
| Decision answer button | Button, 424x72, showing a bold answer label (Approve and start the build, Approve without Android, Ask for changes, Other…) and a short description line below it. Used four times as the answer choices. | Decision option | new | — | [View](./shared-7.png) |
| Recommended tag | Small status label, 112x24, reading Recommended. Shown inside the first decision answer button, Approve and start the build. | Decision answer button | new | — | [View](./shared-8.png) |
| Close icon button | Icon-only button, 32x32, showing a × glyph and labeled Close for accessibility. | HubViewSpecDialog | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Spec review dialog controller | Owns the dialog open and close state, the selected decision option, and the free-text answer draft for the spec review. | Decision panel, Spec review dialog | NEW | new |
| Spec document source | Loads the notification-service spec and its PR context pinned to the exact PR commit so the displayed spec cannot drift from the reviewed revision. | Spec body, Flow, Delivery rules, Cost, Out of scope | packages/hub/src/services/verification-evidence/hub-evidence-service/hub-attached-service/hubPinnedSource.ts | changes |
| Spec section parser | Pure helper that splits the spec document into its summary, flow steps, delivery rule rows, cost note and out-of-scope items. | Spec body, Flow, Delivery rules, Cost, Out of scope | NEW | new |
| Spec decision action | Submits the reviewer's decision for the open spec (approve, approve without Android, ask for changes, or a written answer) to the session's ask. | Decision panel | NEW | new |
| Spec approval reader | Reads approval records and selects the latest approval that exactly binds the reviewed spec revision, so the panel knows whether it is already approved. | Decision panel | packages/hub/src/utils/networking-security/hub-catalog/hubApproval.ts | changes |
| Browser API request helper | Same-origin request helper for the hub API, used to read the spec and send the decision with the existing session cookie. | Spec document source, Spec decision action | packages/hub/src/utils/browserApi.ts | exists |
| Page-scoped service context | Provides and retrieves the page's API, session and project services through Svelte context for the dialog and its sections. | Spec review dialog | packages/hub/src/utils/browserContext.ts | exists |

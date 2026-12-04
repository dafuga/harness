Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | TrackerInboxDetailDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | TrackerInboxDetailDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | TrackerInboxDetailDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Tracker Inbox Detail Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Needs-you question | Top section of the dialog body. Shows the "Needs you" label with its icon and the question prompt asking which export format the weekly report should use. | TrackerInboxDetailDialog | [View](./main-0.png) |
| Answer options group | Labeled choice group ("Choose an answer") with four repeated answer option buttons stacked vertically: Keep CSV only (marked Recommended), Add a PDF copy, Pause the export, and Other…, each with a short description line. | TrackerInboxDetailDialog | [View](./main-1.png) |
| Note composer | Note entry area with a "Your text" label, a multi-line text field for the draft note, and a live character counter showing the count against the 512 limit. | TrackerInboxDetailDialog | [View](./main-2.png) |
| Note actions | Row of three note action buttons (Add note, Flag for follow-up, Review again), each with an icon, followed by a full-width "Review before sending" button that opens the review step. | TrackerInboxDetailDialog | [View](./main-3.png) |
| Review before sending step | Confirmation panel that states the recipient and note subject ("Send this note to ?" with the weekly report export format), shows the quoted note text, and offers Confirm and send (with icon), Edit, and Cancel buttons. | TrackerInboxDetailDialog | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Boxed container that groups related content. It appears as the 864x200 block around the needs-you question and as the 824x144 block around the send preview. | Question card, Send preview card | new | — | [View](./shared-0.png) |
| Question card | Specific card built from the card frame. It is an 864x200 box holding the 'Needs you' heading and the question 'Which export format should the weekly report use?'. | Needs-you question | new | — | [View](./shared-1.png) |
| Send preview card | Specific card built from the card frame. It is an 824x144 box showing 'Send this note to' with the bold target name, followed by the quoted text 'Use the CSV export for finance.' | Review before sending step | new | — | [View](./shared-2.png) |
| Section heading | Heading row with the text 'Needs you' and a 16x16 icon beside it, 824x16 wide. | Needs-you question | new | — | [View](./shared-3.png) |
| Choice list | Group of answer choices labeled 'Choose an answer', 824x96, holding four choice rows. | Answer options group | new | — | [View](./shared-4.png) |
| Choice row | Repeated answer button, 200x96 each. Each shows a title and a description: Keep CSV only, Add a PDF copy, Pause the export, and Other…. The first choice also shows a Recommended tag. | Choice list | new | — | [View](./shared-5.png) |
| Recommended tag | Small 104x24 tag reading 'Recommended', shown inside the 'Keep CSV only' choice. | Choice row | new | — | [View](./shared-6.png) |
| Status badge | Small 64x24 badge reading 'Blocked', shown in the dialog header metadata beside the source label and the 8f3c21a reference. | TrackerInboxDetailDialog | new | — | [View](./shared-7.png) |
| Note text input | Labeled multi-line text area with the label 'Your text', an 824x96 empty field, and a separate '0 / 512' character count beside it. | Note composer | new | — | [View](./shared-8.png) |
| Icon text button | 40px-tall button with a 16x16 icon followed by a text label. It is used for Add note (112 wide), Flag for follow-up (168), Review again (136), and Confirm and send (168). | Note actions, Review before sending step | new | — | [View](./shared-9.png) |
| Text button | 40px-tall button with text only, no icon. It is used for Review before sending (176 wide), Edit (56), and Cancel (80). | Note composer, Review before sending step | new | — | [View](./shared-10.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Inbox item detail store / API | Loads one tracker inbox item by id, including its title, harness, commit, blocked status, open question and answer options, with reactive loading and error state. | Item header, Needs-you question, Answer options group | NEW | new |
| Browser request helper | Sends the item read and note send requests through the existing same-origin session cookie. | Inbox item detail store / API, Note send action | packages/hub/src/utils/browserApi.ts | exists |
| Answer selection controller | Holds the single selected answer option, including the Other free-text path, and resets when the question changes. | Answer options group | NEW | new |
| Note composer controller | Owns the draft note text, the add, flag and review-again note actions, and the review step with edit and cancel transitions. | Note composer, Note actions, Review before sending step | NEW | new |
| Note draft helper | Pure helper that trims the draft, enforces and counts the 512-character limit, and builds the confirmation summary for the recipient and quoted note. | Note composer, Review before sending step | NEW | new |
| Note send action | Sends the confirmed note and chosen answer to the project's agent through the existing comment and agent-request channel, only after the confirm-and-send step. | Review before sending step | packages/hub/src/utils/browser-bridge/browserBridge.ts | changes |
| Item header formatting helper | Pure helper that joins the harness name, short commit and blocked status into the header metadata line and maps status to its display form. | Item header | NEW | new |
| Detail open and close controller | Tracks which inbox item the detail dialog shows, opening and closing it while keeping any unsent note draft for that item. | Inbox item detail store / API, Note composer controller | NEW | new |

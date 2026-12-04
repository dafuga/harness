Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubNeedsYouPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Needs You Page | The complete approved page. | — | [View](./artboard-0.png) |
| Open questions list | Page section under the header that lists the three open questions with choices, stacked vertically in a 1224x272 region. Contains the question cards and nothing else. | HubNeedsYouPage | [View](./main-0.png) |
| Question card | Reusable article card (376x248) for one open question. Each card shows a metadata row with the source label (for example Atlas · release) and relative age with a clock icon, a question heading, and a stack of choice buttons. Repeated three times in the open questions list. | HubNeedsYouPage | [View](./main-1.png) |
| Question card choice buttons | Reusable choice button group inside each question card, stacked full-width (344x40 each). Each button presents one option; a Recommended tag marks the suggested option. Used for two-option and three-option questions. | HubNeedsYouPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Text heading that names a block: the page title "Needs you" in the page header, and each open question's bold question text. | HubNeedsYouPage, Open question card | new | — | [View](./shared-0.png) |
| Status chip | Small chip showing a count or label: the count "3" beside the page title and the "Recommended" label inside a choice button. | HubNeedsYouPage, Choice button | new | — | [View](./shared-1.png) |
| Card frame | Container box that wraps one open question's content, rough size 376x248, holding the topic line, question text, and choice buttons. | Open question card | new | — | [View](./shared-2.png) |
| Open question card | Card built on the card frame for one open question: a topic and age line at the top, the question heading, and a group of choice buttons. Three appear in the open questions region. | Question list row | new | — | [View](./shared-3.png) |
| Question list row | Repeated entry in the open questions list, one per open question; each entry is an open question card. | Question list | new | — | [View](./shared-4.png) |
| Question list | Group of open questions shown in the main content area, rough size 1224x272, with no visible heading of its own. | Open questions list | new | — | [View](./shared-5.png) |
| Topic and age pair | Label and value pair at the top of an open question card: the topic label (for example "Atlas · release") and the age value (for example "12 min ago") with a small clock icon. | Open question card | new | — | [View](./shared-6.png) |
| Choice option group | Group of answer buttons for one question, holding two or three option buttons, rough size 344x120 for the three-option case. | Question card choice buttons | new | — | [View](./shared-7.png) |
| Choice button | Button sized about 344x40 offering one answer to a question, showing an option label such as "Deploy now", "Wait until morning", "Three columns", or "Table", and optionally a Recommended status chip. | Choice option group | new | — | [View](./shared-8.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub Home reading store | Starts and refreshes the signed-in Hub Home reading and keeps its last complete snapshot, which supplies the open questions shown on the page. | Open questions list, Needs you page header | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Hub Home projection client | Reads the authenticated Hub Home projection and exposes its asks only when the account is granted access. | Hub Home reading store | packages/hub/src/components/projects-sessions/hubHomeClient.ts | exists |
| Shared Hub Home context | Provides and retrieves the single Hub Home reading, snapshot cache and live ask updates to the Needs you page. | Needs you page | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Open question selection helper | Filters asks down to open questions that have choices, leaves out blocked work, orders them, and derives the count shown in the page header. | Open questions list, Needs you page header | NEW | new |
| Ask age and wording helper | Formats each question's relative age label and the card wording that goes with it. | Question card | packages/hub/src/components/projects-sessions/hubHomeNotificationText.ts | changes |
| Answer question action | Sends the option chosen on a question card for that ask and refreshes the snapshot once the answer is recorded. | Question card choice buttons | NEW | new |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Blockers Page | The complete approved page. | — | [View](./artboard-0.png) |
| Page header | Shows the "Blockers" title, the total count heading "8 blockers", and the summary line "3 need you · 2 wait on another item · duplicates merged". | HubBlockersPage | [View](./main-0.png) |
| Blocker type filter | A row of filter buttons labeled All, Decision, Cost, Access, Waiting, Person, and Technical, with a leading icon. Used to select which blocker type is shown. | HubBlockersPage | [View](./main-1.png) |
| Blocker type groups | A stacked list of six type groups, each with a heading and a count: Your decision (2), Payment / cost (1), Credential / access (1), Waiting on another item (2), External person (1), and Technical (1). Each group lists its blockers as rows showing the blocker text, an optional status or merged-duplicates note, the owner and status line with relative age, and an icon. Rows are merged when duplicates exist. | HubBlockersPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Box surface that encloses one group's heading and blocker rows. Used as the base for each blocker group card. | Blocker group card | new | — | [View](./shared-0.png) |
| Blocker group card | A specific card built from the card frame, holding a group heading and its blocker list. Six appear under Blocker type groups: Your decision · 2, Payment / cost · 1, Credential / access · 1, Waiting on another item · 2, External person · 1, Technical · 1. | Blocker type groups | new | — | [View](./shared-1.png) |
| Section heading | Heading text at the top of a blocker group card, such as 'Your decision · 2' or 'Technical · 1'. | Blocker group card | new | — | [View](./shared-2.png) |
| Blocker list | Set of blocker rows shown beneath a group's section heading inside its group card. | Blocker group card | new | — | [View](./shared-3.png) |
| Blocker row | One repeated blocker entry. Its title line shows the blocker text, and its meta line shows owner, state, and age, such as 'Notes Coder · Needs you · 46m'. | Blocker list | new | — | [View](./shared-4.png) |
| Duplicate count tag | Small text label on a blocker title line reading '2 duplicates merged' or '3 duplicates merged'. | Blocker row | new | — | [View](./shared-5.png) |
| Recheck status badge | Small labeled status element reading 'Rechecking' on the title line of a waiting blocker. | Blocker row | new | — | [View](./shared-6.png) |
| Filter option button | Labeled button for one blocker type: All, Decision, Cost, Access, Waiting, Person, Technical. Shown in the Blocker type filter row, with no icon-only buttons present. | Blocker type filter | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Blockers store / API | Loads the signed-in account's blocker list and summary counts, keeps the last complete snapshot, and refreshes it for the blockers page. | HubBlockersPage | packages/hub/src/components/projects-sessions/hubHomeReading.ts | changes |
| Hub API request helper | Sends the blockers read requests to the hub API using the existing same-origin session cookie. | Blockers store / API | packages/hub/src/utils/browserApi.ts | exists |
| Blocker grouping helper | Groups blockers into type sections, merges duplicates into a single row with a merged count, orders rows, and computes per-type counts for the filter. | HubBlockersPage, Blocker type filter controller | NEW | new |
| Blocker type filter controller | Holds the selected blocker type (defaulting to all), applies it to the grouped sections, and updates the filter selection state. | HubBlockersPage | NEW | new |
| Blocker summary and age formatter | Formats the page heading count, the breakdown summary line, and each row's relative age from blocker timestamps. | HubBlockersPage | NEW | new |

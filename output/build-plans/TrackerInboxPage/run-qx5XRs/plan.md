Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | TrackerInboxPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Tracker Inbox Page | The complete approved page. | — | [View](./artboard-0.png) |
| Inbox title row | Page title 'Needs you' with a Live indicator (small dot and 'Live' label) showing the live connection status. Sits at the top of the page content. | TrackerInboxPage | [View](./main-0.png) |
| Sync status line | Caption under the title reading 'Synced 3 min ago', showing when the inbox was last synced. | TrackerInboxPage | [View](./main-1.png) |
| Filter bar | Labeled filter group with three toggle buttons: 'Needs you' (count 3), 'Reminders' (count 2), and 'All items' (count 14). Each button shows its label and a count badge. | TrackerInboxPage | [View](./main-2.png) |
| Search field | Search input with a leading search icon, placeholder and accessible label 'Search items by ID or title'. | TrackerInboxPage | [View](./main-3.png) |
| Blocked group heading | Section heading 'Blocked - needs you' with a '3 need you' count label beside it. | TrackerInboxPage | [View](./main-4.png) |
| Blocked asks list | Repeated list of three blocked ask rows. Each row is a clickable link with an ask title (for example 'Field Notes', 'Add offline cache to the survey form', 'Ledger App'), a waiting-time label with icon where applicable ('waiting 3h', 'waiting 1d'), a 'Blocked' tag on the second row, and a question or metadata line (project, ID and status tags such as 'FN-214' and 'Shaping'). Two rows also show a pair of inline answer option buttons: 'Keep archived' / 'Drop archived' and 'Round to whole units' / 'Keep two decimals'. Each row ends with a trailing icon. | TrackerInboxPage | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Status badge | Small label span showing a state word. In the title row it reads "Live" with an 8x8 dot beside it; on an ask card it reads "Blocked". | Inbox title row, Ask card | new | — | [View](./shared-0.png) |
| Section heading | Heading text (h2) that titles a group of content, shown as "Blocked - needs you" at about 160x24. | Blocked group heading | new | — | [View](./shared-1.png) |
| Filter button | Button in the filter group showing a label and a count. Three instances are visible: "Needs you", "Reminders" and "All items", each about 120-136px wide and 40px tall. | Filter bar | new | — | [View](./shared-2.png) |
| Count badge | Small numeric span (24x24) placed inside a filter button, showing the item count: 3, 2 and 14. | Filter button | new | — | [View](./shared-3.png) |
| Search input | Text input about 320x40 with the placeholder "Search by ID or title" and an accessible label "Search items by ID or title". | Search field | new | — | [View](./shared-4.png) |
| Ask list | Vertical list (ul, about 1136x272) that stacks the blocked ask items. | Blocked asks list | new | — | [View](./shared-5.png) |
| Ask row | Repeated list item (li) in the ask list. Each row holds one blocked ask card and, on some rows, a pair of option buttons. Three rows are visible, about 80-112px tall. | Ask list | new | — | [View](./shared-6.png) |
| Card frame | Bordered or filled box that wraps grouped content. It is the base container used by the ask card. | Ask card | new | — | [View](./shared-7.png) |
| Ask card | Card built from the card frame. It is a link region holding a status badge, an ask title (h3), a question line and meta tags such as "Field Notes", "FN-214" and "Shaping". | Ask row | new | — | [View](./shared-8.png) |
| Meta tag | Short inline tag span (about 56-88px wide, 16px tall) showing an ask's project, ID or stage, such as "Field Notes", "FN-214" or "Shaping". | Ask card | new | — | [View](./shared-9.png) |
| Ask option button | Button in an ask row that offers one answer to the ask, about 200x40. Visible labels include "Keep archived", "Drop archived", "Round to whole units" and "Keep two decimals". | Ask row | new | — | [View](./shared-10.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub Home reading store | Provides the shared reactive Hub Home reading that supplies the blocked asks, filter counts and sync time to the inbox. | Blocked asks list, Filter counts, Sync status line | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Hub Home reading refresh | Starts and refreshes the signed-in Hub Home reading and keeps its last complete snapshot so the inbox stays populated between reads. | Blocked asks list, Sync status line | packages/hub/src/components/projects-sessions/hubHomeReading.ts | exists |
| Hub Home projection API client | Reads the authenticated Hub Home projection and exposes its snapshot only when the account has access. | Hub Home reading refresh | packages/hub/src/components/projects-sessions/hubHomeClient.ts | exists |
| Live update feed | Delivers live changes to the inbox so new and resolved asks appear without a reload. | Live indicator, Blocked asks list | packages/hub/src/lib/networking-security/hubLiveUpdates.ts | exists |
| Ask open navigation | Takes a clicked inbox item to its ask's session chat, or to the needs-you list when the ask is gone. | Blocked asks list | packages/hub/src/components/projects-sessions/followNeedsLink.svelte.ts | exists |
| Ask answer action | Submits the chosen answer option for a blocked ask and removes it from the blocked group once accepted. | Blocked asks list | NEW | new |
| Inbox filter and search state | Holds the selected filter (Needs you, Reminders, All items) and the search text, and applies them to the item list with per-filter counts. | Filter bar, Search field, Blocked asks list | NEW | new |
| Blocked grouping and waiting-time helper | Groups blocked items under their heading, counts them, and formats how long each ask has been waiting. | Blocked asks list, Blocked group heading | NEW | new |

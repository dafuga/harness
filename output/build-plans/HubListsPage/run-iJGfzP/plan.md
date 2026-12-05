Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubListsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | HubListsPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Lists Page | The complete approved page. | — | [View](./artboard-0.png) |
| Top bar | Top bar row of the Lists page (e48). Contains the "Lists" page title (h1, e49) and the Alerts group (e58) with three alert links: "Laptop overloaded", "4 need you", and "3 reminders due". Ordinary page content, not a layout header. | HubListsPage | [View](./main-0.png) |
| Scope toggle | Reusable segmented control (group "Show work, personal or both", e50) with three links: Work (with icon), Personal (with icon), and Both. Chooses which lists the page shows. | HubListsPage | [View](./main-1.png) |
| Summary and new list bar | Row below the top bar (e73). Contains the summary line (e74, "9 lists · 4 on Home · 55 items left") and the "New list" button (e75, link with plus icon). | HubListsPage | [View](./main-2.png) |
| Lists grid | Unordered list container (ul, e78) that holds six list cards in a single contiguous group: Groceries, Atlas release checklist, Delta invoice checklist, Packing for the January visit, Home repairs, Birch beta feedback, Gift ideas, Books to read, and Cedar cleanup. Note: the grid shows nine items in the primary design. | HubListsPage | [View](./main-3.png) |
| List card | Repeated card item (li) inside the Lists grid, one per list. Each card has a full-card "Open [list name]" link, a title heading (h3), a status line with a date or state label (for example "Sat 5 Dec", "Today 18:00", "Due now", "All done"), a progress bar with a count (for example "5 of 12 done"), and tag and status items (scope tag such as Personal or Work, On Home marker with icon, optional "New items" marker, and a note such as "2 new from Family" or "Changed today 09:12"). | HubListsPage | [View](./main-4.png) |
| Progress bar | Reusable progress control inside each List card. It is a labelled image-role group (for example "5 of 12 done") with a filled track and a text count beside it. Repeated once per list card. | HubListsPage | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Segmented control | Group labelled 'Show work, personal or both' with three link options: Work and Personal each show a small icon beside the word, and Both shows the word only. Sets which lists are shown. | Scope toggle | new | — | [View](./shared-0.png) |
| Alert chip | Link-style chip in the Alerts group with an icon or a small dot beside a short message, such as Laptop overloaded, 4 need you, and 3 reminders due. | Top bar | new | — | [View](./shared-1.png) |
| Section heading | Heading element with the visible text Lists, shown at the top of the page in the top bar. | Top bar | new | — | [View](./shared-2.png) |
| New list button | Link styled as a button with a small icon and the text New list. Starts a new list. | Summary and new list bar | new | — | [View](./shared-3.png) |
| Card frame | Bordered box around the content of a single list tile. | List card | new | — | [View](./shared-4.png) |
| List tile | Whole-card link to one list. Shows the list name as a heading, a due date label, a progress track and fill with its caption, a scope tag (Work or Personal), an On Home chip, and a changed-time line. The entire card opens the list. This is the repeated row of the Tile collection. | List card, Lists grid | reuse | List card | [View](./shared-5.png) |
| Tile collection | Unordered list container that holds the list tiles in the lists area. | Lists grid | new | — | [View](./shared-6.png) |
| Progress track and fill | Thin meter made of a track and a fill that shows how many items of a list are done. The count caption (for example 5 of 12 done) is separate text and is not part of this component. | Progress bar, List tile | new | — | [View](./shared-7.png) |
| Scope tag | Small tag with an icon and the word Work or Personal, showing which scope a list belongs to. | List tile | new | — | [View](./shared-8.png) |
| On Home chip | Small chip with an icon and the words On Home, shown on a list tile when the list is on the Home page. | List tile | new | — | [View](./shared-9.png) |
| Due date label | Short label with an icon after the text that shows a list's date or state, for example Sat 5 Dec, Today 18:00, Due now, Fri 8 Jan, or All done. | List tile | new | — | [View](./shared-10.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Lists workspace store | Reactive client store for the personal workspace that loads the signed-in account's lists, holds the persisted Work, Personal or Both scope choice, and exposes the filtered lists. | Lists header scope control, Lists grid, Lists summary line | packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts | changes |
| Lists API endpoint | Server endpoint that returns the signed-in account's lists for the personal workspace and accepts new list creation. | Lists workspace store, Create-list action | packages/hub/src/routes/api/hub-personal/+server.ts | changes |
| Create-list action | Mutation action that submits a new list from the New list button and refreshes the lists store when it succeeds. | New list button | NEW | new |
| Hub Home alerts source | Shares the Hub Home reading so the Alerts group and the On Home markers on each list card read one snapshot. | Alerts group, On Home markers on list cards | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Alert click routing | Sends a clicked alert to its ask's session chat, or to the needs-you list when no single ask applies. | Alert chips in the header | packages/hub/src/components/projects-sessions/followNeedsLink.svelte.ts | exists |
| Alert wording helper | Builds the short wording for each alert chip from the Hub Home notification data. | Alert chips in the header | packages/hub/src/components/projects-sessions/hubHomeNotificationText.ts | exists |
| List progress and summary helper | Pure helper that computes per-list done fractions for progress bars and the page totals (list count, lists on Home, items left) from the filtered lists. | Lists summary line, List card progress bars | NEW | new |
| List date label helper | Pure formatter that turns each list's due, finished, or changed timestamps into the short date and status line shown on its card. | List card status line | NEW | new |

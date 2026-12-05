Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Lists Page | The complete approved page. | — | [View](./artboard-0.png) |
| Page title | The page heading "Lists" at the top of the main content area, in the header row. | HubListsPage | [View](./main-0.png) |
| Scope selection | A grouped control labeled "Show work, personal or both" with Work, Personal, and Both options that filter which lists appear in the collection. | HubListsPage | [View](./main-1.png) |
| Alerts | A group of attention items in the header, each showing a message with an optional count and linking to its destination: "Laptop overloaded", "4 need you", and "3 reminders due". | HubListsPage | [View](./main-2.png) |
| Summary and new list bar | The row below the header with the summary line "9 lists · 4 on Home · 55 items left" and the "New list" action with its plus icon. | HubListsPage | [View](./main-3.png) |
| List collection | The main list of nine repeated list cards in display order: Groceries, Atlas release checklist, Delta invoice checklist, Packing for the January visit, Home repairs, Birch beta feedback, Gift ideas, Books to read, and Cedar cleanup. Each card shows an open link covering the card, the list name, an optional due date or status, a progress bar with a "done" count, a Work or Personal scope tag, an optional "On Home" label, and a last activity note. Groceries also shows a "New items" marker. | HubListsPage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Page title heading | Header frame (1224x64) holding the h1 'Lists' at the top of the main area. | Page title | new | — | [View](./shared-0.png) |
| Scope segmented control | Group labelled 'Show work, personal or both' (256x48) with three tab links: Work (16 px icon), Personal (16 px icon) and Both (no icon). | Scope selection | new | — | [View](./shared-1.png) |
| Alert chip | Link chip inside the Alerts group (432x48 total) with a leading 16 px icon or 8 px dot and a short label: 'Laptop overloaded', '4 need you' (dot) and '3 reminders due'. | Alerts | new | — | [View](./shared-2.png) |
| Summary line | Text line '9 lists · 4 on Home · 55 items left' (192x24) that summarises the list collection. | Summary and new list bar | new | — | [View](./shared-3.png) |
| New list button | Link button (104x48) with a 16 px leading icon and the label 'New list'. | Summary and new list bar | reuse | List card | [View](./shared-4.png) |
| List collection grid | Unordered list (1160x368) that holds the nine list cards in three columns with 16 px gaps. | List collection | new | — | [View](./shared-5.png) |
| List card | Whole card is one link (376x112) with a title row, an optional date or status badge, a tag row and an activity line. Nine instances: Groceries, Atlas release checklist, Delta invoice checklist, Packing for the January visit, Home repairs, Birch beta feedback, Gift ideas, Books to read, Cedar cleanup. | List collection | reuse | List card | [View](./shared-6.png) |
| Card title heading | h3 with the list name in the card's title row (for example Groceries or Atlas release checklist). | List card | reuse | List card | [View](./shared-7.png) |
| Card date or status badge | Text with a 16 px icon in the card's title row, shown on some cards only: a date ('Sat 5 Dec', 'Today 18:00', 'Fri 8 Jan') or a status ('Due now', 'All done'). | List card | reuse | List card | [View](./shared-8.png) |
| Card progress meter | Meter with role img and a label such as '5 of 12 done', 'All 9 done' or '0 of 6 done'. It has a track, a fill and a text label. | List card | reuse | List card | [View](./shared-9.png) |
| Card tag chip | Work or Personal tag with a 16 px icon and the word, at the start of the card's tag row. | List card | reuse | List card | [View](./shared-10.png) |
| Card On Home chip | Chip 'On Home' with a 16 px icon. Shown on the four cards that are on Home: Groceries, Atlas release checklist, Delta invoice checklist and Packing for the January visit. | List card | reuse | List card | [View](./shared-11.png) |
| Card activity line | Text at the end of the card's tag row, such as 'Changed today 09:12', 'Atlas ticked 2 today', 'Chores added 1' or 'Finished Mon 30 Nov'. | List card | reuse | List card | [View](./shared-12.png) |
| New items dot | Icon-only 8 px dot with the accessible label 'New items'. It sits before the '2 new from Family' text on the Groceries card only. | List card | reuse | List card | [View](./shared-13.png) |

Non-visual modules
| Module | What it does | Used by | Status |
| --- | --- | --- | --- |
| Page title | The heading text for the page. | Page heading "Lists" (e49) | Implied by design |
| Lists summary | Total number of lists, number of lists shown on Home, and total items left across all lists. | Summary line "9 lists · 4 on Home · 55 items left" (e74) | Implied by design |
| Scope selection | Which scope is currently chosen (Work, Personal, or Both) for filtering the list collection. | Scope control "Show work, personal or both" with Work (e51), Personal (e54), and Both (e57) | Implied by design |
| Alerts | Zero or more attention items, each with a message, an optional count, and a destination. | Alerts group (e58), "Laptop overloaded" alert (e59, e62), "4 need you" alert (e64, e66), "3 reminders due" alert (e67, e70) | Implied by design |
| New list action | Entry point for creating a new list. | "New list" action (e75) with its plus icon (e76) | Implied by design |
| List collection | The lists shown on the page, in display order. | List container (e78) holding the nine list cards (e79, e99, e118, e137, e156, e171, e186, e201, e216) | Implied by design |
| List name | The display name of each list. | Groceries (e82), Atlas release checklist (e102), Delta invoice checklist (e121), Packing for the January visit (e140), Home repairs (e159), Birch beta feedback (e174), Gift ideas (e189), Books to read (e204), Cedar cleanup (e219) | Implied by design |
| List open link | Destination for opening a list. The link has no visible text, so its accessible label "Open [list name]" must be available. | Card link on Groceries (e80), Card link on Atlas release checklist (e100), Card link on Delta invoice checklist (e119), Card link on Packing for the January visit (e138), Card link on Home repairs (e157), Card link on Birch beta feedback (e172), Card link on Gift ideas (e187), Card link on Books to read (e202), Card link on Cedar cleanup (e217) | Implied by design |
| Due date or status | Optional timing or completion label for a list, such as a date, a time, "Due now", or "All done". Absent on some lists. | "Sat 5 Dec" on Groceries (e83), "Today 18:00" on Atlas release checklist (e103), "Due now" on Delta invoice checklist (e122), "Fri 8 Jan" on Packing for the January visit (e141), "All done" on Cedar cleanup (e220) | Implied by design |
| Item progress | Completed item count and total item count for each list. Drives the progress text and the progress bar. | Progress bars (e86, e106, e125, e144, e162, e177, e192, e207, e223), Progress text "5 of 12 done", "7 of 9 done", "3 of 4 done", "3 of 18 done", "2 of 7 done", "2 of 14 done", "0 of 6 done", "4 of 11 done", "All 9 done" (e89, e109, e128, e147, e165, e180, e195, e210, e226) | Implied by design |
| List scope tag | Whether each list is Work or Personal, shown as an icon and label on the card. | "Personal" on Groceries (e91), Packing for the January visit (e149), Home repairs (e167), Gift ideas (e197), Books to read (e212), "Work" on Atlas release checklist (e111), Delta invoice checklist (e130), Birch beta feedback (e182), Cedar cleanup (e228) | Implied by design |
| Home pin status | Whether a list is shown on Home. Lists on Home display an "On Home" label. | "On Home" on Groceries (e94), Atlas release checklist (e114), Delta invoice checklist (e133), Packing for the January visit (e152) | Implied by design |
| Last activity note | A short phrase describing the latest change to each list, such as a time, a day, a count of additions, or a finished state. | "2 new from Family" on Groceries (e98), "Atlas ticked 2 today" on Atlas release checklist (e117), "Changed today 09:12" on Delta invoice checklist (e136), "Changed Sun 29 Nov" on Packing for the January visit (e155), "Chores added 1" on Home repairs (e170), "Birch added 3 this week" on Birch beta feedback (e185), "Changed Tue 24 Nov" on Gift ideas (e200), "Changed Wed 18 Nov" on Books to read (e215), "Finished Mon 30 Nov" on Cedar cleanup (e231) | Implied by design |
| New items marker | Flag showing a list has items added by someone else since the last visit. Has the accessible label "New items". | Small marker on Groceries card (e97) | Implied by design |
| Change scope behavior | Choosing Work, Personal, or Both changes which lists appear in the collection. | Scope control options Work (e51), Personal (e54), Both (e57) | Implied by design |
| Open alert behavior | Activating an alert navigates to its destination. | "Laptop overloaded" (e59), "4 need you" (e64), "3 reminders due" (e67) | Implied by design |
| Create list behavior | Activating the New list action starts creating a new list. | "New list" action (e75) | Implied by design |
| Open list behavior | Activating a list card opens that list. | List open links on all nine cards (e80, e100, e119, e138, e157, e172, e187, e202, e217) | Implied by design |

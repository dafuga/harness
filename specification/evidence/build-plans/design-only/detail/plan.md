# HubListDetailPage

[Verbatim CLI output](plan.txt) · [Generation receipt](run.json)

## Main page components

| Name | What it does | Used by | Image |
| --- | --- | --- | --- |
| HubListDetailPage | The complete approved page. | — | [View](artboard-0.png) |
| Page header and list summary | Breadcrumb 'Lists / Groceries' with the meta line 'Personal list · 12 items · 7 left' below it. | HubListDetailPage | [View](main-0.png) |
| Status chips | Top-right chips: 'Laptop overbooked', '4 need you', '3 reminders due'. | HubListDetailPage | [View](main-1.png) |
| List actions | 'Edit list' and 'Delete list' buttons, with Delete styled in red. | HubListDetailPage | [View](main-2.png) |
| To do section | 'To do' heading with the add-item input and yellow Add button, followed by open item rows. Each row has a drag handle, a checkbox, a title and a provenance line. Some rows have a 'New' badge. The Olive oil row is highlighted and shows a trash icon. | HubListDetailPage | [View](main-3.png) |
| Done section | 'Done 5' heading with a 'Clear done' link, checked and struck-through items (Bread, Eggs), and a 'Show 3 more' link. | HubListDetailPage | [View](main-4.png) |
| Progress card | 'Progress' card showing '5 of 12 done', a green progress bar, and the line '7 left · last change 13:28 by Family'. | HubListDetailPage | [View](main-5.png) |
| Tracking card | 'Tracking' card with a 'Change the data' link, a Show on Home toggle, and Due and Reminder rows with their dates. | HubListDetailPage | [View](main-6.png) |
| Agents that can add card | Card with Family and Chores agent chips, an 'Add an agent' button, and helper text about permissions. | HubListDetailPage | [View](main-7.png) |

## Shared components

| Name | What it does | Used by | Design library match | Image |
| --- | --- | --- | --- | --- |
| Lists breadcrumb | Breadcrumb 'Lists / Groceries': a muted 'Lists /' link followed by the list name in bold. | Page header and list summary | Proposed design | [View](shared-0.png) |
| List meta line | Small muted summary line 'Personal list · 12 items · 7 left'. | Page header and list summary | Proposed design | [View](shared-1.png) |
| Status chip | Rounded pill-shaped chip with a leading icon or dot and a short status label, for example 'Laptop overloaded', '4 need you' and '3 reminders due'. | Status chips | Proposed design | [View](shared-2.png) |
| Edit list button | Outlined button with a pencil icon and the label 'Edit list'. | List actions | Proposed design | [View](shared-3.png) |
| Delete list button | Outlined destructive button with a red trash icon, red label 'Delete list' and a reddish border. | List actions | Proposed design | [View](shared-4.png) |
| Section heading | 'To do' section label at the top of the open items column. | To do section | Proposed design | [View](shared-5.png) |
| Add item field | Text input with the placeholder 'Add an item' for quickly entering a new list item. | To do section | Proposed design | [View](shared-6.png) |
| Add button | Small yellow primary button labelled 'Add' next to the add-item input. | To do section | Proposed design | [View](shared-7.png) |
| Open item row | Item row with a drag handle, an empty checkbox, the item title and a muted provenance line such as 'Family added 18:36'. | To do section | Proposed design | [View](shared-8.png) |
| Drag handle | Small grip icon at the left of each open item row. | To do section | Proposed design | [View](shared-9.png) |
| Item checkbox | Empty square checkbox before an open item's title. | To do section | Proposed design | [View](shared-10.png) |
| New badge | Small light-blue pill labelled 'New' on the right of recently added item rows. | To do section | Proposed design | [View](shared-11.png) |
| Highlighted item row | The Olive oil row with a shaded background and a trash icon visible at its right edge. | To do section | Proposed design | [View](shared-12.png) |
| Row remove icon | Trash icon at the right edge of the highlighted item row. | To do section | Proposed design | [View](shared-13.png) |
| Done heading with count | 'Done' label followed by the completed count, here 5. | Done section | Proposed design | [View](shared-14.png) |
| Clear done link | Underlined text link 'Clear done' to the right of the Done heading. | Done section | Proposed design | [View](shared-15.png) |
| Done item row | Completed item row with a filled green checkbox and the title shown struck through, for example Bread. | Done section | Proposed design | [View](shared-16.png) |
| Show more link | Text link 'Show 3 more' below the visible done items. | Done section | Proposed design | [View](shared-17.png) |
| Side card | White rounded card with a bold title, used for the right-column panels. | Progress card, Tracking card, Agents that can add card | Proposed design | [View](shared-18.png) |
| Progress count | Large '5 of 12' figure followed by a smaller 'done' label. | Progress card | Proposed design | [View](shared-19.png) |
| Progress bar | Horizontal track partly filled in green to show the share of items done. | Progress card | Proposed design | [View](shared-20.png) |
| Change the data link | Underlined text link 'Change the data' in the Tracking card header. | Tracking card | Proposed design | [View](shared-21.png) |
| Show on Home toggle | Green on/off switch for the Show on Home setting. | Tracking card | Proposed design | [View](shared-22.png) |
| Tracking setting row | Setting row with a bold label and muted explanation on the left and its value on the right, for example 'Due' with 'Sat 5 Dec, 10:00'. | Tracking card | Proposed design | [View](shared-23.png) |
| Agent chip | Pill-shaped chip with an agent icon, the agent name and a remove x, for example Family and Chores. | Agents that can add card | Proposed design | [View](shared-24.png) |
| Add an agent button | Outlined pill button labelled 'Add an agent'. | Agents that can add card | Proposed design | [View](shared-25.png) |
| Permission helper text | Muted text in a tinted box explaining that agents can add items and tick the ones they finish, but only you can rename, reorder or delete. | Agents that can add card | Proposed design | [View](shared-26.png) |

## Non-visual modules

| Name | What it does | Used by | Status |
| --- | --- | --- | --- |
| List identity and breadcrumb | Each list has a name (Groceries, Atlas release checklist) shown in a Lists / name breadcrumb on desktop and as the heading on mobile. Users need to know which list they are on and get back to the Lists index (back arrow on mobile). The list belongs to a collection of lists. | Page header / breadcrumb, Mobile top bar with back arrow | Implied by design |
| List summary meta | A line of descriptive meta: ownership or privacy (Personal list), count of items and how many are open or done (12 items · 7 left; 9 items · 2 left), and on one list a 'Write list' style access note. Needed to give quick context about the list size and who can see or change it. The counts must stay consistent with the items. | Subtitle under the page title | Implied by design |
| List-level actions | Users can edit the list (rename or change its settings) and delete the whole list. Delete is visually distinct as destructive. Both are list-level and only available on desktop in the header. On mobile a more-options menu (three dots) presumably holds list actions. | Edit list button, Delete list button, Mobile overflow menu | Implied by design |
| Attention status chips | Cross-list status counts shown at the top of the page: items like 'Laptop overbooked', 'N need you', and 'N reminders due'. They give the user ambient awareness of things needing attention elsewhere in the product. They are summary counts and states, not part of this list's items. Shown on desktop only. | Top-right status chips | Implied by design |
| Progress | Progress of the list: done count out of total (5 of 12 done, 7 of 9 done) with a proportional bar. A supporting line says how many are left and when and by whom the list was last changed (e.g. last change 13:28 by Family; by Atlas). Users need to see how close the list is to completion and who or what touched it recently. Derived from item completion and a change history with actor and time. | Progress card, Mobile progress bar and '5 of 12 done' label | Implied by design |
| Open items (To do) | The list of unfinished items under a To do heading with an open count. Each item has a title, an unchecked checkbox, and an optional secondary line saying who or what added it and when (Family added 18:36; Chores added Mon 30 Nov; Atlas added 15:70), or a status note (Waiting on you · Atlas asked 4D ago). Some items carry a 'New' marker for recent additions. Users need to see what remains and where each item came from. Item sources can be a person group, a system area, or an agent. | To do section, Item rows, New badge, Provenance line | Implied by design |
| Item completion toggle | Each item can be checked to move it to done, and unchecked in Done to move back. Checking changes the progress, counts and list placement. Done items show struck through text with a filled check. | Item checkboxes, Done section rows, Progress card, Counts | Implied by design |
| Item ordering | Open items have drag handles, so users can reorder them. The order is kept per list. Done items do not show handles. | Drag handles on open items | Implied by design |
| Item row hover / selection state | A row (Olive oil) is highlighted and shows an extra control (a trash or remove icon) at its right on desktop, implying per-item actions appear on hover or focus, such as deleting an item. | Highlighted item row, Row action icon | Implied by design |
| Add item | A text input with an Add button to create a new item. On desktop it sits at the top of the To do section; on mobile it is pinned at the bottom. Needed for quick capture. Empty input should presumably not add. New items appear as open items, attributed to the current user. | Add an item field, Add button | Implied by design |
| Done items and clearing | A Done section with its count lists completed items, collapsed to a few with a 'Show N more' link to expand the rest. A Clear done action removes all completed items. Needed to keep the list tidy while preserving recent completions. Done items on the Atlas list show agent-completed ones too. | Done section, Show more link, Clear done link | Implied by design |
| Tracking settings | A Tracking card with a 'Change the data' (change the details) link. It shows three list settings: Show on Home toggle (with explanation that progress appears in the Lists card on Home), Due date (with a note it appears on Reminders and the calendar; e.g. Sat 5 Dec, 10:00; Today, 10:00), and Reminder (delivered in Hub and on iPhone; Fri 4 Dec, 19:00 or At the due time). Users need to control whether and when the list surfaces elsewhere. On mobile these are condensed to a due date chip, a On Home chip and a Tracking link. | Tracking card, Show on Home toggle, Due row, Reminder row, Mobile chips and Tracking link | Implied by design |
| Agents that can add | A card listing which agents are allowed to add items to this list (Family and Chores; or Atlas), each as a removable chip, plus an Add an agent control. Helper text explains that they can add and tick the ones they finish, but only you can rename, reorder or delete. This sets permissions per list and explains the limits. Not shown on mobile. | Agents that can add card, Agent chips with remove, Add an agent button, Permission explanation | Implied by design |
| Responsive differences | On mobile the page is a single column: header with back and more menu, progress, due and Home chips with Tracking link, items, Done, and a pinned add bar. The side cards (progress, tracking, agents), status chips and header buttons are condensed or moved into the menu and Tracking link. | Mobile layout | Implied by design |

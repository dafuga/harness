# HubListDetailPage design comparison

| Design scope | Found | Missed | Extra | Library decision agrees |
| --- | --- | --- | --- | --- |
| Data needs | 7 | 0 | 5 | — |
| main | 3 | 1 | 5 | — |
| shared | 9 | 2 | 18 | 8/9 |
| All visual parts | 13 | 3 | 23 | — |
| Direct uses | 7 | 14 | 30 | — |

The main-step counts exclude the full-page row supplied by the renderer. Names and documented design correspondences identify parts. A data field can serve more than one need. Library agreement requires the same reuse decision and the named library component when one is specified. The denominator includes matched parts with a reference decision.

Named library reuse found: 0/1. Generated extras are measured against the desktop reference; some may be appropriate for the other supplied artboards.

## Parts and picture overlap

| Reference | Generated | Placement | Library decision (ref → gen) | Crop IoU | Match evidence |
| --- | --- | --- | --- | --- | --- |
| List detail page | HubListDetailPage | main → main | — → — | 0.787 | Both denote the entire selected list. The generated root picture includes application chrome. |
| List item row | Open item row | shared → shared | reuse · List items → no library match | 0.649 | Both depict the titled checklist row with completion, ordering and attribution. The generated plan gives done and highlighted variants separate identities. |
| Progress section | Progress card | main → main | — → — | 0.869 | Both group completed and remaining counts with a progress meter. |
| Tracking section | Tracking card | main → main | — → — | 0.888 | Both group Home visibility, due time and reminder settings. |
| Agents that can add | Agents that can add card | main → main | — → — | 0.954 | Both contain membership chips, an add action and the agents’ permissions. |
| Settings row | Tracking setting row | shared → shared | no library match → no library match | 0.000 | Both show a setting label, explanatory line and value in the tracking list. |
| Add agent button | Add an agent button | shared → shared | no library match → no library match | 0.319 | Both open agent selection from the dashed control next to the chips. |
| Setting toggle | Show on Home toggle | shared → shared | no library match → no library match | 0.141 | Both are the switch for the list’s Home visibility. |
| Add item input | Add item field | shared → shared | no library match → no library match | 0.556 | Both accept the item label. The generated plan separates the adjacent submission button. |
| Card frame | Side card | shared → shared | no library match → no library match | 0.869 | Both are the repeated rounded container for sidebar panels. |
| Agent chip | Agent chip | shared → shared | no library match → no library match | 0.330 | Same design label |
| Progress bar | Progress bar | shared → shared | no library match → no library match | 0.000 | Same design label |
| Section heading | Section heading | shared → shared | no library match → no library match | 0.095 | Same design label |
| List detail sidebar | — | main | — | — | Missed |
| Settings list | — | shared | no library match | — | Missed |
| Label and value pair | — | shared | no library match | — | Missed |
| — | Page header and list summary | main | — | — | Extra |
| — | Status chips | main | — | — | Extra |
| — | List actions | main | — | — | Extra |
| — | To do section | main | — | — | Extra |
| — | Done section | main | — | — | Extra |
| — | Lists breadcrumb | shared | no library match | — | Extra |
| — | List meta line | shared | no library match | — | Extra |
| — | Status chip | shared | no library match | — | Extra |
| — | Edit list button | shared | no library match | — | Extra |
| — | Delete list button | shared | no library match | — | Extra |
| — | Add button | shared | no library match | — | Extra |
| — | Drag handle | shared | no library match | — | Extra |
| — | Item checkbox | shared | no library match | — | Extra |
| — | New badge | shared | no library match | — | Extra |
| — | Highlighted item row | shared | no library match | — | Extra |
| — | Row remove icon | shared | no library match | — | Extra |
| — | Done heading with count | shared | no library match | — | Extra |
| — | Clear done link | shared | no library match | — | Extra |
| — | Done item row | shared | no library match | — | Extra |
| — | Show more link | shared | no library match | — | Extra |
| — | Progress count | shared | no library match | — | Extra |
| — | Change the data link | shared | no library match | — | Extra |
| — | Permission helper text | shared | no library match | — | Extra |

Mean crop IoU 0.497 over 13 of 16 reference parts. Geometry is comparable only on the same artboard and blob.

## Data needs

| Reference need | Generated need | Description | Match evidence |
| --- | --- | --- | --- |
| List identity and scope | List identity and breadcrumb | Each list has a name (Groceries, Atlas release checklist) shown in a Lists / name breadcrumb on desktop and as the heading on mobile. Users need to know which list they are on and get back to the Lists index (back arrow on mobile). The list belongs to a collection of lists. | The selected list name identifies which list is open. |
| List identity and scope | List summary meta | A line of descriptive meta: ownership or privacy (Personal list), count of items and how many are open or done (12 items · 7 left; 9 items · 2 left), and on one list a 'Write list' style access note. Needed to give quick context about the list size and who can see or change it. The counts must stay consistent with the items. | The subtitle explicitly distinguishes a personal list and access information. |
| Completion and progress | List summary meta | A line of descriptive meta: ownership or privacy (Personal list), count of items and how many are open or done (12 items · 7 left; 9 items · 2 left), and on one list a 'Write list' style access note. Needed to give quick context about the list size and who can see or change it. The counts must stay consistent with the items. | The subtitle gives total and remaining item counts. |
| Completion and progress | Progress | Progress of the list: done count out of total (5 of 12 done, 7 of 9 done) with a proportional bar. A supporting line says how many are left and when and by whom the list was last changed (e.g. last change 13:28 by Family; by Atlas). Users need to see how close the list is to completion and who or what touched it recently. Derived from item completion and a change history with actor and time. | The value is expressed as completed items out of total. |
| Recent item activity | Progress | Progress of the list: done count out of total (5 of 12 done, 7 of 9 done) with a proportional bar. A supporting line says how many are left and when and by whom the list was last changed (e.g. last change 13:28 by Family; by Atlas). Users need to see how close the list is to completion and who or what touched it recently. Derived from item completion and a change history with actor and time. | The supporting progress text includes the actor and time of the last change. |
| Item text and order | Open items (To do) | The list of unfinished items under a To do heading with an open count. Each item has a title, an unchecked checkbox, and an optional secondary line saying who or what added it and when (Family added 18:36; Chores added Mon 30 Nov; Atlas added 15:70), or a status note (Waiting on you · Atlas asked 4D ago). Some items carry a 'New' marker for recent additions. Users need to see what remains and where each item came from. Item sources can be a person group, a system area, or an agent. | The unfinished-item entries carry their displayed titles. |
| Recent item activity | Open items (To do) | The list of unfinished items under a To do heading with an open count. Each item has a title, an unchecked checkbox, and an optional secondary line saying who or what added it and when (Family added 18:36; Chores added Mon 30 Nov; Atlas added 15:70), or a status note (Waiting on you · Atlas asked 4D ago). Some items carry a 'New' marker for recent additions. Users need to see what remains and where each item came from. Item sources can be a person group, a system area, or an agent. | The entries include who added each item, its time and the New badge. |
| Completion and progress | Item completion toggle | Each item can be checked to move it to done, and unchecked in Done to move back. Checking changes the progress, counts and list placement. Done items show struck through text with a filled check. | Changing a checkmark moves the item between done and outstanding states and updates counts. |
| Item text and order | Item ordering | Open items have drag handles, so users can reorder them. The order is kept per list. Done items do not show handles. | The per-list sequence of draggable items is retained. |
| Completion and progress | Done items and clearing | A Done section with its count lists completed items, collapsed to a few with a 'Show N more' link to expand the rest. A Clear done action removes all completed items. Needed to keep the list tidy while preserving recent completions. Done items on the Atlas list show agent-completed ones too. | Completed items and the done count determine the done group. |
| Home visibility | Tracking settings | A Tracking card with a 'Change the data' (change the details) link. It shows three list settings: Show on Home toggle (with explanation that progress appears in the Lists card on Home), Due date (with a note it appears on Reminders and the calendar; e.g. Sat 5 Dec, 10:00; Today, 10:00), and Reminder (delivered in Hub and on iPhone; Fri 4 Dec, 19:00 or At the due time). Users need to control whether and when the list surfaces elsewhere. On mobile these are condensed to a due date chip, a On Home chip and a Tracking link. | Show on Home is an explicit list setting. |
| Due date and reminder | Tracking settings | A Tracking card with a 'Change the data' (change the details) link. It shows three list settings: Show on Home toggle (with explanation that progress appears in the Lists card on Home), Due date (with a note it appears on Reminders and the calendar; e.g. Sat 5 Dec, 10:00; Today, 10:00), and Reminder (delivered in Hub and on iPhone; Fri 4 Dec, 19:00 or At the due time). Users need to control whether and when the list surfaces elsewhere. On mobile these are condensed to a due date chip, a On Home chip and a Tracking link. | The tracking description distinguishes the due date from its reminder. |
| Allowed agents and permissions | Agents that can add | A card listing which agents are allowed to add items to this list (Family and Chores; or Atlas), each as a removable chip, plus an Add an agent control. Helper text explains that they can add and tick the ones they finish, but only you can rename, reorder or delete. This sets permissions per list and explains the limits. Not shown on mobile. | Membership chips identify permitted agents and the text distinguishes agent and owner actions. |
| — | List-level actions | Users can edit the list (rename or change its settings) and delete the whole list. Delete is visually distinct as destructive. Both are list-level and only available on desktop in the header. On mobile a more-options menu (three dots) presumably holds list actions. | Extra |
| — | Attention status chips | Cross-list status counts shown at the top of the page: items like 'Laptop overbooked', 'N need you', and 'N reminders due'. They give the user ambient awareness of things needing attention elsewhere in the product. They are summary counts and states, not part of this list's items. Shown on desktop only. | Extra |
| — | Item row hover / selection state | A row (Olive oil) is highlighted and shows an extra control (a trash or remove icon) at its right on desktop, implying per-item actions appear on hover or focus, such as deleting an item. | Extra |
| — | Add item | A text input with an Add button to create a new item. On desktop it sits at the top of the To do section; on mobile it is pinned at the bottom. Needed for quick capture. Empty input should presumably not add. New items appear as open items, attributed to the current user. | Extra |
| — | Responsive differences | On mobile the page is a single column: header with back and more menu, progress, due and Home chips with Tracking link, items, Done, and a pinned add bar. The side cards (progress, tracking, agents), status chips and header buttons are condensed or moved into the menu and Tracking link. | Extra |

## Direct uses

| Result | Caller → part |
| --- | --- |
| Missed | List detail page → List detail sidebar |
| Missed | List detail page → List item row |
| Missed | List detail page → Add item input |
| Missed | List detail page → Section heading |
| Missed | List detail sidebar → Progress section |
| Missed | List detail sidebar → Tracking section |
| Missed | List detail sidebar → Agents that can add |
| Missed | Progress section → Section heading |
| Missed | Tracking section → Settings list |
| Missed | Agents that can add → Section heading |
| Missed | Settings list → Card frame |
| Missed | Settings list → Section heading |
| Missed | Settings list → Settings row |
| Missed | Settings row → Label and value pair |
| Extra | List detail page → [extra] Page header and list summary |
| Extra | List detail page → [extra] Status chips |
| Extra | List detail page → [extra] List actions |
| Extra | List detail page → [extra] To do section |
| Extra | List detail page → [extra] Done section |
| Extra | List detail page → Progress section |
| Extra | List detail page → Tracking section |
| Extra | List detail page → Agents that can add |
| Extra | [extra] Page header and list summary → [extra] Lists breadcrumb |
| Extra | [extra] Page header and list summary → [extra] List meta line |
| Extra | [extra] Status chips → [extra] Status chip |
| Extra | [extra] List actions → [extra] Edit list button |
| Extra | [extra] List actions → [extra] Delete list button |
| Extra | [extra] To do section → Section heading |
| Extra | [extra] To do section → Add item input |
| Extra | [extra] To do section → [extra] Add button |
| Extra | [extra] To do section → List item row |
| Extra | [extra] To do section → [extra] Drag handle |
| Extra | [extra] To do section → [extra] Item checkbox |
| Extra | [extra] To do section → [extra] New badge |
| Extra | [extra] To do section → [extra] Highlighted item row |
| Extra | [extra] To do section → [extra] Row remove icon |
| Extra | [extra] Done section → [extra] Done heading with count |
| Extra | [extra] Done section → [extra] Clear done link |
| Extra | [extra] Done section → [extra] Done item row |
| Extra | [extra] Done section → [extra] Show more link |
| Extra | Progress section → [extra] Progress count |
| Extra | Tracking section → Card frame |
| Extra | Tracking section → [extra] Change the data link |
| Extra | Agents that can add → [extra] Permission helper text |

## Model receipts

| Step | Attempt | Model | Effort | Minutes | USD |
| --- | --- | --- | --- | ---: | ---: |
| data | 1 | claude-sonnet-5-5 | medium | 0.291 | 0.023976 |
| main | 1 | claude-sonnet-5-5 | medium | 0.097 | 0.015520 |
| shared | 1 | claude-sonnet-5-5 | medium | 0.122 | 0.020732 |
| shared | 2 | claude-opus-5-5 | high | 0.555 | 0.099044 |

Design library supplied to this run: List card, List items, Agent-kept rows, Refresh states and the live card on the Lists page, Live list on Home, on Scheduled and as a session card. The renderer supplies the full-page row.

Reference SHA-256: 8c94a1a3c89bac663bbc92c491508d937ac1504516a60fa023257143ee9ea22e

Generated SHA-256: 19c23c6ee50049971885a3fddc16285d43fa1e67f57af26628e395656895f37e

Correspondences: 67af829198dd0506af25be6cd6e8f2f30dac7400c18d636c3fe08660185c94d5

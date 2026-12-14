# HubListDetailPage design comparison

| Design scope | Found | Missed | Extra | Library decision agrees |
| --- | --- | --- | --- | --- |
| Data needs | 7 | 0 | 5 | — |
| main | 3 | 1 | 6 | — |
| shared | 9 | 2 | 15 | 9/9 |
| All visual parts | 13 | 3 | 21 | — |
| Direct uses | 6 | 15 | 28 | — |

The main-step counts exclude the full-page row supplied by the renderer. Names and documented design correspondences identify parts. A data field can serve more than one need. Library agreement requires the same reuse decision and the named library component when one is specified. The denominator includes matched parts with a reference decision.

Named library reuse found: 1/1. Generated extras are measured against the desktop reference; some may be appropriate for the other supplied artboards.

## Parts and picture overlap

| Reference | Generated | Placement | Library decision (ref → gen) | Crop IoU | Match evidence |
| --- | --- | --- | --- | --- | --- |
| List detail page | HubListDetailPage | main → main | — → — | 0.787 | The complete selected list; the rendered root includes app chrome. |
| List item row | Open item row | shared → shared | reuse · List items → reuse · List items | 0.733 | The reusable titled item has a checkbox and provenance. Completed and highlighted variants are separately proposed. |
| Progress section | Progress card | main → main | — → — | 0.932 | Groups completed and remaining counts with the meter. |
| Tracking section | Tracking card | main → main | — → — | 0.974 | Groups the Home switch, due time and reminder. |
| Agents that can add | Agents that can add card | main → main | — → — | 0.970 | Groups agents, membership controls and permission guidance. |
| Settings row | Tracking setting row | shared → shared | no library match → no library match | 0.067 | Puts the setting label and explanation beside its value. |
| Add agent button | Add an agent button | shared → shared | no library match → no library match | 0.352 | Opens agent selection from the outlined control. |
| Agent chip | Removable agent chip | shared → shared | no library match → no library match | 0.367 | Shows an agent next to a remove affordance. |
| Setting toggle | Show on Home toggle | shared → shared | no library match → no library match | 0.046 | The binary control changes Home visibility. |
| Add item input | Add item text field | shared → shared | no library match → no library match | 0.703 | Accepts the item label, with submission modeled separately. |
| Section heading | To do section heading | shared → shared | no library match → no library match | 0.156 | Labels the open items section; the generated row has narrower use than the reference heading. |
| Card frame | Progress card frame | shared → shared | no library match → no library match | 0.932 | Frames a right-column panel; only the progress caller is declared in the generated plan. |
| Progress bar | Progress bar | shared → shared | no library match → no library match | 0.000 | Same design label |
| List detail sidebar | — | main | — | — | Missed |
| Settings list | — | shared | no library match | — | Missed |
| Label and value pair | — | shared | no library match | — | Missed |
| — | List title and summary | main | — | — | Extra |
| — | List actions | main | — | — | Extra |
| — | Attention status chips | main | — | — | Extra |
| — | Add item | main | — | — | Extra |
| — | To do list | main | — | — | Extra |
| — | Done list | main | — | — | Extra |
| — | Breadcrumb heading | shared | no library match | — | Extra |
| — | List summary line | shared | no library match | — | Extra |
| — | Edit list button | shared | no library match | — | Extra |
| — | Delete list button | shared | no library match | — | Extra |
| — | Attention status chip | shared | no library match | — | Extra |
| — | Add button | shared | no library match | — | Extra |
| — | New badge | shared | no library match | — | Extra |
| — | Drag handle | shared | no library match | — | Extra |
| — | Highlighted item row with trailing control | shared | no library match | — | Extra |
| — | Done group header | shared | no library match | — | Extra |
| — | Clear done link | shared | no library match | — | Extra |
| — | Completed item row | shared | reuse · List items | — | Extra |
| — | Show more link | shared | no library match | — | Extra |
| — | Change the date link | shared | no library match | — | Extra |
| — | Agent permission note | shared | no library match | — | Extra |

Mean crop IoU 0.540 over 13 of 16 reference parts. Geometry is comparable only on the same artboard and blob.

## Data needs

| Reference need | Generated need | Description | Match evidence |
| --- | --- | --- | --- |
| List identity and scope | List identity and breadcrumb | A single list with a name (Groceries, Atlas release checklist) shown in a Lists / name breadcrumb heading, so the user knows which list they are in and can return to the lists overview. On mobile a back arrow and the name stand in for the breadcrumb. | Names the opened list. |
| List identity and scope | List summary line | A short descriptor of the list: who it belongs to (Personal list or Write list), how many items it has, and how many are still to do. It gives context at a glance before the user reads the items. | States the scope and list metadata. |
| Completion and progress | List summary line | A short descriptor of the list: who it belongs to (Personal list or Write list), how many items it has, and how many are still to do. It gives context at a glance before the user reads the items. | Includes total and remaining items. |
| Item text and order | Items with completion state | Each list item has a title and a done or not-done state. Open items appear under To do and completed items appear under Done, where they are struck through. The user can tick a checkbox to move an item between the two groups. This is the core purpose of the page. | Carries the visible item titles. |
| Item text and order | Item ordering and reordering | Open items have drag handles, so the user can set their priority or order by dragging them. Done items have no handles, so reordering applies only to open items. | Retains the draggable sequence. |
| Completion and progress | Items with completion state | Each list item has a title and a done or not-done state. Open items appear under To do and completed items appear under Done, where they are struck through. The user can tick a checkbox to move an item between the two groups. This is the core purpose of the page. | Separates outstanding and completed entries. |
| Completion and progress | Done group management | The Done group shows a count and a Clear done action to remove all completed items at once. A Show N more control collapses long done lists, so only the first few completed items show by default. The count of five on Done in the first and third images shows two items while saying five, which is why the rest are hidden. | Shows completed entries and their count. |
| Completion and progress | Progress | Overall completion is shown as a count (5 of 12 done, 7 of 9 done) with a progress bar. A line notes how many are left and when the last change happened and who made it, such as 7 left, last change 13:26 by Family. It gives a quick sense of how close the list is to finished and who last touched it. On mobile only the bar and count appear. | Gives completed, total and remaining values. |
| Recent item activity | Item provenance and recency | Some items show who added them and when, such as Family added 18:36, Chores added Mon 30 Nov, Atlas added 20:70, or Atlas waiting on you with a time. Items can be added by people or agents, so attribution tells the user where an item came from and how fresh it is. Done items can also show who ticked them and when, such as Atlas ticked 13:45. | Names the actor and time. |
| Recent item activity | New marker | Items added since the user last looked are flagged New, so they can spot changes made by others without rereading the list. | Identifies newly added items. |
| Recent item activity | Progress | Overall completion is shown as a count (5 of 12 done, 7 of 9 done) with a progress bar. A line notes how many are left and when the last change happened and who made it, such as 7 left, last change 13:26 by Family. It gives a quick sense of how close the list is to finished and who last touched it. On mobile only the bar and count appear. | Shows who last changed the list and when. |
| Home visibility | Show on Home setting | A toggle that controls whether the list's progress appears on the Home page. It is on in both desktop pictures, and mobile shows an On Home chip with the same state. Changing it affects another screen, so the toggle's note says what it does. | Records whether Home displays the list. |
| Due date and reminder | Due date | The list can have a due date that is shown on Reminders and the calendar, such as Sat 5 Dec 10:00 or Today 10:00. The date makes it show up where the user plans their time. The Change the date link lets them edit it. | Identifies the due time. |
| Due date and reminder | Reminder | The list can have a reminder that notifies the user in the Hub and on their iPhone, at a set time or at the due time, such as Fri 4 Dec 10:00 or At the due time. It shows the channels used and the timing, so the user knows when and where they will be told. | Identifies the separate reminder time. |
| Home visibility | Tracking summary entry on mobile | On mobile the Tracking card is condensed into a date chip, an On Home chip and a Tracking link. The link presumably opens the full tracking settings, which are not shown on the page itself. | The compact status includes Home visibility. |
| Due date and reminder | Tracking summary entry on mobile | On mobile the Tracking card is condensed into a date chip, an On Home chip and a Tracking link. The link presumably opens the full tracking settings, which are not shown on the page itself. | The compact status includes the list date. |
| Allowed agents and permissions | Agents that can add | The list has a set of agents allowed to add items, such as Family, Chores or Atlas, shown as removable chips. The user can remove an agent or add another with Add an agent. A note explains that these agents can add and tick items but cannot remove, rewrite or delete them. It is shown only on desktop and tells the user who can change the list on their behalf. | Covers membership, permitted actions and owner controls. |
| — | List-level actions: edit and delete | The user can edit the list (rename or change its settings) and delete the whole list. Deleting needs to be clearly separate from editing because it is destructive. On mobile these actions are folded into an overflow menu. | Extra |
| — | Attention summary chips | Counts of things across the account that need the user's attention, such as laptop overloaded, items that need the user, and reminders due. They are global status signals, not tied to this list, and are shown only on desktop. | Extra |
| — | Item row focus and actions | One row appears highlighted with a hover or selected state and shows a small action control at the right, which suggests per-item actions such as edit or remove. The pictures do not show what the actions are. | Extra |
| — | Add item | The user can type a new item and submit it with an Add button. It sits at the top of the list on desktop and is pinned at the bottom of the screen on mobile so it stays reachable. The placeholder says Add an item. The desktop version says agents can also add items. | Extra |
| — | Responsive layout | On desktop the page has a main item column and a side column with Progress, Tracking and Agents. On mobile these collapse to one column with a back arrow, a compact progress bar and chips, the items, and a pinned add bar. Agent permissions and the summary chips are not shown on mobile. | Extra |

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
| Missed | Agents that can add → Card frame |
| Missed | Agents that can add → Section heading |
| Missed | Settings list → Card frame |
| Missed | Settings list → Section heading |
| Missed | Settings list → Settings row |
| Missed | Settings row → Label and value pair |
| Extra | List detail page → [extra] List title and summary |
| Extra | List detail page → [extra] List actions |
| Extra | List detail page → [extra] Attention status chips |
| Extra | List detail page → [extra] Add item |
| Extra | List detail page → [extra] To do list |
| Extra | List detail page → [extra] Done list |
| Extra | List detail page → Progress section |
| Extra | List detail page → Tracking section |
| Extra | List detail page → Agents that can add |
| Extra | [extra] List title and summary → [extra] Breadcrumb heading |
| Extra | [extra] List title and summary → [extra] List summary line |
| Extra | [extra] List actions → [extra] Edit list button |
| Extra | [extra] List actions → [extra] Delete list button |
| Extra | [extra] Attention status chips → [extra] Attention status chip |
| Extra | [extra] Add item → Add item input |
| Extra | [extra] Add item → [extra] Add button |
| Extra | [extra] To do list → [extra] Add button |
| Extra | [extra] To do list → Section heading |
| Extra | [extra] To do list → List item row |
| Extra | [extra] To do list → [extra] New badge |
| Extra | [extra] To do list → [extra] Drag handle |
| Extra | [extra] To do list → [extra] Highlighted item row with trailing control |
| Extra | [extra] Done list → [extra] Done group header |
| Extra | [extra] Done list → [extra] Clear done link |
| Extra | [extra] Done list → [extra] Completed item row |
| Extra | [extra] Done list → [extra] Show more link |
| Extra | Tracking section → [extra] Change the date link |
| Extra | Agents that can add → [extra] Agent permission note |

## Model receipts

| Step | Attempt | Model | Effort | Minutes | USD |
| --- | --- | --- | --- | ---: | ---: |
| data | 1 | claude-sonnet-5-5 | medium | 0.330 | 0.025622 |
| main | 1 | claude-sonnet-5-5 | medium | 0.191 | 0.022256 |
| shared | 1 | claude-sonnet-5-5 | medium | 0.136 | 0.022676 |
| shared | 2 | claude-opus-5-5 | high | 0.583 | 0.097892 |

Design library supplied to this run: List card, List items, Agent-kept rows, Refresh states and the live card on the Lists page, Live list on Home, on Scheduled and as a session card. The renderer supplies the full-page row.

Reference SHA-256: 8c94a1a3c89bac663bbc92c491508d937ac1504516a60fa023257143ee9ea22e

Generated SHA-256: 09e5a16239528f394896a512126533061701a8dafb90e60be75d1ed5905af4af

Correspondences: 8cd49f2b7e807d46ea8b6f661ec75b1023fc8e3cf9fbee62abf5cc1e34c989a6

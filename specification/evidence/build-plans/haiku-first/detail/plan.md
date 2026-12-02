# HubListDetailPage

Command `harness plan page HubListDetailPage`. [Verbatim output](plan.txt) · [Full receipt](run.json).

| Step | Attempt | Model | Minutes | USD | Exact inputs and result |
| --- | --- | --- | --- | --- | --- |
| data | 1 | claude-haiku-5-5 high | 0.438 | 0.002816 | [Receipt](step-data-1.json) |
| main | 1 | claude-haiku-5-5 high | 0.391 | 0.002758 | [Receipt](step-main-1.json) |
| shared | 1 | claude-haiku-5-5 high | 1.310 | 0.009505 | [Receipt](step-shared-1.json) |
| shared | 2 | claude-sonnet-5-5 medium | 0.321 | 0.034130 | [Receipt](step-shared-2.json) |

## Main page components

| Name | What it does | Used by | Image |
| --- | --- | --- | --- |
| HubListDetailPage | The complete approved page. | — | [View](artboard-0.png) |
| Page header | Top band with the breadcrumb 'Lists / Groceries', the list meta line ('Personal list · 12 items · 7 left'), and the Edit list and Delete list buttons at the right. | HubListDetailPage | [View](main-0.png) |
| To do | Main open-items card with the 'To do' heading and open count, the 'Add an item' text field with its Add button above the list, and the numbered open rows (checkbox, item name, meta line, New badge, drag handle, hover trash icon). | HubListDetailPage | [View](main-1.png) |
| Done | Completed-items section below To do with the 'Done' heading and count, a Clear done action, checked rows with strikethrough text, and a 'Show 3 more' link at the bottom. | HubListDetailPage | [View](main-2.png) |
| Progress | Right-side card titled 'Progress' showing the summary '5 of 12 done', a progress bar, and the remaining count line ('7 left · last change ...'). | HubListDetailPage | [View](main-3.png) |
| List settings panel | Right-side panel with stacked rows: Tracking (with a 'Change the rule' action), Show on Home (toggle with a short explanation), Due (date and time with a note about reminders and calendar), and Reminder (value with a note about when it is sent). | HubListDetailPage | [View](main-4.png) |
| Agents that can add | Right-side card listing the agents allowed to add items as chips (Family, Chores), an 'Add an agent' action, and a short explanation of what agents can do with the list. | HubListDetailPage | [View](main-5.png) |

## Shared components

| Name | What it does | Used by | Design library match | Image |
| --- | --- | --- | --- | --- |
| Breadcrumb | Lists / Groceries path at the top left of the page header, showing the parent and current list name. | Page header | new · — | [View](shared-0.png) |
| List meta line | Small secondary line reading Personal list · 12 items · 7 left. | Page header | new · — | [View](shared-1.png) |
| Header action buttons | Edit list outlined button with pencil icon and Delete list outlined button with red text, side by side at the right of the header. | Page header | new · — | [View](shared-2.png) |
| Add item row | Text field with the placeholder Add an item and a yellow Add button at its right. | To do | new · — | [View](shared-3.png) |
| List item row | Open item row with checkbox, item name, secondary meta line, optional New badge and a trailing handle or hover icon. In Done the same row shows a checked green box with struck-through text. | To do, Done | adapt · List items | [View](shared-4.png) |
| Clear done link | Underlined text action Clear done at the right of the Done heading. | Done | new · — | [View](shared-5.png) |
| Show more link | Underlined text link Show 3 more at the bottom of the Done list. | Done | new · — | [View](shared-6.png) |
| Progress bar | Thin rounded track with a green fill showing done versus total. | Progress | new · — | [View](shared-7.png) |
| Change link | Small underlined text action at the right of a settings row header, such as Change the date. | List settings panel | new · — | [View](shared-8.png) |
| Toggle setting row | Row with a bold label, a short explanation below and a green on switch at the right (Show on Home). | List settings panel | new · — | [View](shared-9.png) |
| Agent chip | Rounded chip with a two-letter avatar, agent name and a remove x, for example Family and Chores. | Agents that can add | new · — | [View](shared-10.png) |
| Add an agent button | Outlined pill button labelled Add an agent next to the agent chips. | Agents that can add | new · — | [View](shared-11.png) |

## Non-visual modules

| Name | What it does | Used by | Status |
| --- | --- | --- | --- |
| List identity and location | Each list has a name (e.g., Groceries, Atlas release checklist) and sits under a Lists parent, shown as a breadcrumb. The list's scope is shown as a Personal list. The page needs the name and parent to show where the user is. | Desktop page header breadcrumb (Lists / Groceries), Desktop page title, Mobile top bar title | Implied by design |
| Item counts and progress | The list tracks total items and how many are done, and shows the remainder (e.g., 5 of 12 done, 7 of 9 done, 7 left). The progress bar is a visual of done versus total. Without this data the progress summary cannot be shown. | Desktop Progress card (count and bar), Mobile progress bar under the top bar | Implied by design |
| Open items (To do) | Each open item has text and a checkbox that marks it done. Open items are ordered and numbered, and the To do heading shows how many are open. The list needs an ordered set of unfinished items. | Desktop To do section, Mobile open-item list | Implied by design |
| Item provenance | Each item records who added it (a family member or an agent such as Family, Chores, or Atlas) and when (e.g., 18:36, Mon 30 Nov). This is shown as a secondary line under the item name. | Desktop item rows (meta line under item name), Mobile item rows (meta line under item name) | Implied by design |
| Recently added marker | Some items carry a New badge, which distinguishes recently added items from older ones. The data needs a flag or timestamp that drives this badge. | Desktop item rows (New badge on Oat milk and Candles for Saturday), Mobile item rows (New badge) | Implied by design |
| Item reordering | Open items can be placed in an order. The visible drag handles and row numbers show that position is stored and can be changed by the user. | Desktop To do rows (row numbers), Mobile open-item rows (drag handles) | Implied by design |
| Item removal from a row | A single item can be removed from the list. A trash icon appears on the hovered row (Olive oil) on desktop. | Desktop To do row hover action | Implied by design |
| Completed items (Done) | Checked items are kept in a separate Done section with a count, shown with strikethrough. The section has a limited visible set with a Show N more control (e.g., Show 3 more), so the page needs both the full done set and a way to expand it. | Desktop Done section (count, checked rows, Show 3 more), Mobile Done section (count and checked rows) | Implied by design |
| Clear done action | Completed items can be cleared in one action, so the page needs a bulk action that acts on the Done set. | Desktop Done section header (Clear done), Mobile Done section header (Clear done) | Implied by design |
| Add an item | A text field with the placeholder Add an item, and an Add button, let the user create a new open item. On mobile this sits as a fixed bar at the bottom of the screen. | Desktop add row above To do items, Mobile sticky bottom add bar | Implied by design |
| Due date and time | The list has a due date and time (e.g., Sat 5 Dec, 10:00). The Due card says the due time is applied to reminders and the calendar, so the due value feeds those. | Desktop Due card, Mobile due chip under the progress bar | Implied by design |
| Reminder timing | The list has a reminder value that is separate from the due time (e.g., Fri 4 Dec, 10:00, or At the due time). The Reminder row shows when the user is reminded. | Desktop Reminder row in the side panel | Implied by design |
| Home placement and progress visibility | The list can be shown or hidden on the Home screen, controlled by a Show on Home toggle. When shown, its progress appears on the Home card. The mobile view shows the On Home status as a chip. | Desktop Show on Home toggle card, Mobile On Home chip | Implied by design |
| Tracking rule | The list is linked to a tracking rule, shown in the Tracking card with a Change the rule action. The design does not show the rule's contents, only that a rule exists and can be changed. | Desktop Tracking card (Change the rule), Mobile Tracking link | Implied by design |
| Agents allowed to add items | Agents (e.g., Family, Chores, Atlas) can be granted permission to add items to the list. The panel lists the current agents, offers an Add an agent action, and includes a short explanation of what those agents can do with the list. | Desktop Agents that can add card | Implied by design |
| List-level actions | The list can be edited or deleted as a whole. | Desktop page header Edit list button, Desktop page header Delete list button, Mobile top bar overflow menu (contents not visible in the picture) | Implied by design |
| Back navigation (mobile) | On mobile, a back control returns the user from the list to the Lists area, so the page needs a parent route. | Mobile top bar back arrow | Implied by design |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub List Detail Page | The complete approved page. | — | [View](./artboard-0.png) |
| Page header | Top bar of the main content area with the current list's title and the 'Lists /' location breadcrumb. | HubListDetailPage | [View](./main-0.png) |
| Attention alerts | Strip of alert links shown in the header, currently 'Laptop overloaded' with '4 need you' and '3 reminders due'. | HubListDetailPage | [View](./main-1.png) |
| List summary and actions | One-line summary of the list with its item count and number of items left, plus the Edit list and Delete list actions. | HubListDetailPage | [View](./main-2.png) |
| To do list | Heading with the unfinished item count and the list of open items. Each row has a done checkbox, a drag handle for reordering, and an optional added-by note and 'New' tag. | HubListDetailPage | [View](./main-3.png) |
| Add item | Text field for typing a new item name and an Add button that puts the item in the To do list. | HubListDetailPage | [View](./main-4.png) |
| Done list | Heading with the finished item count, the finished items with tick boxes, a 'Show more' control for hidden finished items, and a 'Clear done' action. | HubListDetailPage | [View](./main-5.png) |
| Progress | Progress card showing the number done out of the total, the number left, a progress bar, and a line about the last change and who made it. | HubListDetailPage | [View](./main-6.png) |
| Tracking | Card with the 'Show on Home' switch, the list's due date and time, the reminder time, and a 'Change the date' action. | HubListDetailPage | [View](./main-7.png) |
| Agents that can add | Card listing the agents allowed to add items to this list, each with a remove control, an 'Add an agent' link, and a note explaining what agents can and cannot do. | HubListDetailPage | [View](./main-8.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Page title with list breadcrumb | Groceries heading with the Lists / breadcrumb label in the page header. | Page header | new | — | [View](./shared-0.png) |
| Alerts group | Labelled group of attention links shown in the page header. | Attention alerts | new | — | [View](./shared-1.png) |
| Alert link | Link row with a small icon or dot and a count or message, such as Laptop overloaded, 4 need you and 3 reminders due. | Attention alerts | new | — | [View](./shared-2.png) |
| List summary line | Text line stating the list type, item count and items left, for example Personal list, 12 items, 7 left. | List summary and actions | new | — | [View](./shared-3.png) |
| List action link | Icon and text link for Edit list and Delete list, placed beside the list summary. | List summary and actions | new | — | [View](./shared-4.png) |
| Progress meter | Meter bar with the N of M done label, the done count in small text and the items-left footer line. | Progress | adapt | List card | [View](./shared-5.png) |
| Section panel frame | Bordered panel that holds a section heading and its content. | To do list, Done list, Progress, Tracking, Agents that can add | adapt | List items | [View](./shared-6.png) |
| Panel heading | Heading row with an h3 title, used for To do, Done, Progress, Tracking and Agents that can add. | To do list, Done list, Progress, Tracking, Agents that can add | adapt | List items | [View](./shared-7.png) |
| Count chip | Small numeric badge beside a section heading showing how many items are in To do or Done. | To do list, Done list | new | — | [View](./shared-8.png) |
| Add item field with Add button | Single-line text field with the Add an item placeholder and an Add button at its end. | Add item | reuse | List items | [View](./shared-9.png) |
| List item row | Row with drag handle, tick checkbox, item text, optional attribution line and optional New badge. | To do list | reuse | List items | [View](./shared-10.png) |
| Drag handle button | Icon-only control labelled Drag to reorder at the start of an open item row. | To do list | reuse | List items | [View](./shared-11.png) |
| Item tick checkbox | Checkbox control at the start of an item row that ticks the item off. | To do list, Done list | reuse | List items | [View](./shared-12.png) |
| New badge | Small status badge reading New on items added since the list was last opened. | To do list | reuse | List items | [View](./shared-13.png) |
| Delete item icon button | Icon-only button labelled Delete with the item name, shown on the Olive oil row. | To do list | reuse | List items | [View](./shared-14.png) |
| Done list row | Ticked item row with a checked checkbox and struck-through text, without a drag handle or attribution line. | Done list | adapt | List items | [View](./shared-15.png) |
| Clear done link | Text action link that clears the ticked items from the Done list. | Done list | reuse | List items | [View](./shared-16.png) |
| Inline text link | Plain text link for Show 3 more, Change the date and Add an agent. | To do list, Tracking, Agents that can add | new | — | [View](./shared-17.png) |
| Tracking setting row | Row with a bold label, a small explanatory line and a right-aligned value such as a date or time. | Tracking | new | — | [View](./shared-18.png) |
| Show on Home switch | On or off switch for the Show on Home setting. | Tracking | new | — | [View](./shared-19.png) |
| Agent chip | Chip with an agent name and initials avatar, shown for each agent that can add items. | Agents that can add | new | — | [View](./shared-20.png) |
| Remove agent button | Icon-only x button that removes an agent, labelled Remove with the agent name. | Agents that can add | new | — | [View](./shared-21.png) |

Non-visual modules
| Module | What it does | Used by | Status |
| --- | --- | --- | --- |
| Hub name | The product name shown as the sidebar brand label. | Sidebar brand label 'Harness Hub' (e5) | Implied by design |
| Main navigation destinations | The list of app sections the user can go to, each with an icon and a label: Home, Tasks, Reminders, Lists, Agents, Projects, Scheduled, Plans. | Pages navigation (e6) and its eight links (e7 to e40) | Implied by design |
| Open item counts per section | Number of items still needing attention in a section. Shown as 4 for Tasks and 3 for Reminders. | Tasks count badge (e15), Reminders count badge (e20) | Implied by design |
| Account destination | A link to account settings, with an icon and the label Settings. | Account navigation (e42) and Settings link (e43 to e46) | Implied by design |
| Current list name | The name of the list being viewed, used as the page title. Shows 'Groceries'. Note: the summary line (e67) calls the same list 'Personal list', so the approved design has two different names for it. Confirm which one the summary should use. | Page title 'Groceries' (e49), List summary line (e67) for the name mismatch | Implied by design |
| Location breadcrumb | A label showing where the user is in the app, shown before the list name as 'Lists /'. | Breadcrumb 'Lists /' (e50) | Implied by design |
| Attention alerts | A set of alert messages, each with a short title, a count or detail, an icon, and a link. Shown: 'Laptop overloaded' with '4 need you', and '3 reminders due'. | Alerts strip (e51), Laptop overloaded alert (e52, e55, e57, e58, e59), Reminders due alert (e60, e63) | Implied by design |
| List summary | A one-line summary of the list: its name, total item count (12), and number of items still left (7). | Summary line 'Personal list · 12 items · 7 left' (e67) | Implied by design |
| Edit list action | A control that lets the user change the list's details. | Edit list link with icon (e68, e69) | Implied by design |
| Delete list action | A control that lets the user delete the whole list. | Delete list link with icon (e71, e72) | Implied by design |
| Unfinished item count | Number of items still to do, shown beside the To do heading (7). | To do heading count (e77, e78) | Implied by design |
| To do items | The unfinished items in the list, in order. Each has a name, a done checkbox, and a drag handle for reordering. Visible items: Oat milk, Candles for Saturday, Lemons, Olive oil, Coffee beans, Dishwasher tablets, Birthday card for Dad. | To do item list (e82) with its seven rows (e83 to e166) | Implied by design |
| Item added-by note | A small line under an item showing who added it and when, such as 'Family added · 18:36' or 'Chores added · Mon 30 Nov'. | Oat milk note (e93), Candles for Saturday note (e106), Dishwasher tablets note (e155) | Implied by design |
| New item marker | A small tag on items added recently. Shown on Oat milk and Candles for Saturday. | 'New' tag on Oat milk (e94, e95), 'New' tag on Candles for Saturday (e107, e108) | Implied by design |
| Reorder items | The user can drag unfinished items to change their order. Each To do item has a drag handle; Done items do not show one. | Drag to reorder handles on To do items (e84, e97, e110, e121, e135, e146, e158) | Implied by design |
| Mark item done or not done | The user can tick an item to finish it or untick it to make it open again. | Done checkboxes on To do items (e87, e100, e113, e124, e138, e149, e161), Done checkboxes on Bread and Eggs (e176, e187) | Implied by design |
| Delete item | The user can remove a single item from the list. Only the Olive oil row shows a delete control in this design, while the other rows do not. This may be a hover or focus state. Confirm it before relying on it. | Delete Olive oil button (e130, e131) | Implied by design |
| Add item | The user types a new item name into a text field and adds it to the To do list. | Add an item text field (e79, e80), Add button (e81) | Implied by design |
| Done item count | Number of finished items, shown beside the Done heading (5). | Done heading count (e168, e169) | Implied by design |
| Done items | The finished items. Each has a name and a tick box. Two are visible (Bread, Eggs) and three more are hidden behind 'Show 3 more'. | Done item list (e171) with Bread (e172) and Eggs (e183) | Implied by design |
| Show more done items | A control that reveals the rest of the finished items. The count is 3 more. | Show 3 more link (e195) | Implied by design |
| Clear done items | A control that removes all finished items from the list at once. | Clear done link (e170) | Implied by design |
| Progress totals | Number of finished items out of the total (5 of 12), the number left (7), and a progress bar showing the share done. | Progress count '5 of 12 done' (e201, e202), Progress bar labelled '5 of 12 done' (e203, e204, e205), '7 left' count (e206) | Implied by design |
| Last change record | The time and the person or agent behind the most recent change to the list. Shown as 'last change 18:36 by Family'. | Progress footer text (e206) | Implied by design |
| Show on Home setting | An on or off switch that controls whether this list's progress appears in the Lists card on Home. Labelled 'Show on Home', with the description 'Progress in the Lists card on Home'. | Show on Home switch (e213, e214, e215, e216) | Implied by design |
| Due date | The date and time the list is due, shown as 'Sat 5 Dec, 10:00'. Labelled 'On Reminders and the calendar'. | Due date row (e217 to e221) | Implied by design |
| Change due date action | A control that lets the user change the due date. | Change the date link (e211) | Implied by design |
| Reminder time | The time a reminder for this list fires, shown as 'Fri 4 Dec, 18:00'. Labelled 'In Hub and on iPhone'. | Reminder row (e222 to e226) | Implied by design |
| Agents with add permission | The agents allowed to add items to this list. Shown: Family (initials FA) and Chores (initials CH). | Agents that can add list (e230, e231, e232, e234, e235) | Implied by design |
| Remove agent action | A control on each agent that removes its permission to add items to the list. | Remove Family button (e233), Remove Chores button (e236) | Implied by design |
| Add agent action | A link that lets the user give another agent permission to add items to the list. | Add an agent link (e237) | Implied by design |
| Agent permission explanation | Fixed text saying what agents can do: add items and tick the ones they finish. Only the owner can rename, reorder or delete. | Permissions note (e238) | Implied by design |

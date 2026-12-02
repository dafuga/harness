# HubListDetailPage comparison

[Generated plan](plan.md) · [Reference output](../../reference/detail-plan.txt)

Each row below compares the original row and its generated counterpart, including ownership, behavior and callers. Matching uses the same registered ID first, then unique identical PNG bytes. A matching picture identifies a visible region and can still represent a different proposed component. A dash indicates no match by either rule.

## Will build

Reference 14 rows. Generated 17 rows.

| Reference part | Reference row | Generated part | Generated row | Match |
| --- | --- | --- | --- | --- |
| [List detail page](../../reference/list-detail/list-detail.png) | page part · Show progress and grouped items. Restore saved changes on reopen. · Target page | [List detail page](0-list-detail-page.png) | page part · Lay out the list summary, actions, items card and sidebar; own add, complete, reorder and delete state. · Target page | same registered ID, same crop |
| [List detail sidebar](../../reference/list-detail/sidebar.png) | page part · Compose three page-specific sections in the detail sidebar. · List detail page | [List detail sidebar](14-list-detail-sidebar.png) | page-specific · Stack the progress, tracking and agents cards. · List detail page | same registered ID, same crop |
| [Agents that can add](../../reference/list-detail/agents-section.png) | page-specific · Bind the allowed agents, remove action and add picker to this list. · List detail sidebar | [Agents card](20-agents-card.png) | page-specific · Show allowed agents as removable chips, an add agent chip and a note. · List detail sidebar | same crop bytes |
| [Progress section](../../reference/list-detail/progress-section.png) | page-specific · Show completed and remaining counts, the last change and progress. · List detail sidebar | [Progress card](15-progress-card.png) | page-specific · Show the done count, progress bar and last change. · List detail sidebar | same crop bytes |
| [Tracking section](../../reference/list-detail/tracking-section.png) | page-specific · Bind Show on Home, Due and Reminder to the selected list. · List detail sidebar | [Tracking card](17-tracking-card.png) | page-specific · Show Home toggle, due date and reminder, and link to change the date. · List detail sidebar | same crop bytes |
| [List item row](../../reference/list-detail/item-row.png) | shared · Share To do and Done rows. Show the New badge and Family added time alongside editing and undo. · List detail page | [List item row](7-list-item-row.png) | — | same registered ID, same crop |
| [Add agent button](../../reference/list-detail/add-agent.png) | shared · Open the agent picker from the dashed add control. · Agents that can add | — | — | — |
| [Add item input](../../reference/list-detail/add-item.png) | shared · Add one or several items by keyboard or button. · List detail page | [Add item row](5-add-item-row.png) | page-specific · Take new item text and add it on Add. · Items card | same crop bytes |
| [Agent chip](../../reference/list-detail/agent-chip.png) | shared · Show initials, agent name and an accessible remove button. · Agents that can add | [Agent chip](21-agent-chip.png) | shared · Show an agent avatar and name with a remove control. · Agents card | same crop bytes |
| [Progress bar](../../reference/list-detail/progress-bar.png) | shared · Expose completion and render the measured fraction. · Progress section | [Progress meter](16-progress-meter.png) | shared · Draw a bar filled to the share of items done. · Progress card | same crop bytes |
| [Section heading](../../reference/list-detail/section-heading.png) | shared · Render a label, optional count and trailing action. · List detail page, Progress section, Agents that can add, Settings list | — | — | — |
| [Setting toggle](../../reference/list-detail/tracking-toggle.png) | shared · Expose an accessible on/off switch and disabled state. · Tracking section | [Toggle switch](19-toggle-switch.png) | shared · Switch for showing the list on Home. · Tracking card | same crop bytes |
| [Settings list](../../reference/list-detail/settings-list.png) | shared · Frame settings rows with a labelled card header and optional action. · Tracking section | — | — | — |
| [Settings row](../../reference/list-detail/settings-row.png) | shared · Render a title and optional subtitle beside a value or control. · Tracking section, Settings list | — | — | — |
| [Label and value pair](../../reference/list-detail/detail-list.png) | — | [Setting row](18-setting-row.png) | shared · Show a title and hint with a toggle or value. · Tracking card | same registered ID, different crop |
| — | — | [Done subheader](11-done-subheader.png) | page-specific · Show the done count and the Clear done link. · Items card | additional generated row |
| — | — | [Items card](3-items-card.png) | page-specific · Group the open items, the add row, the done items, clear done and show more. · List detail page | additional generated row |
| — | — | [List summary actions](1-list-summary-actions.png) | page-specific · Show the scope, item count and items left, with edit and delete list actions. · List detail page | additional generated row |
| — | — | [Icon delete button](10-icon-delete-button.png) | shared · Icon-only button that deletes the hovered item. · List item row | additional generated row |
| — | — | [Item check box](8-item-check-box.png) | shared · Toggle an item's done state with a check mark. · List item row | additional generated row |
| — | — | [Text link](12-text-link.png) | shared · Inline text link action for clear done, show more and change the date. · Done subheader, Show more link, Tracking card | additional generated row |
| — | — | [Show more link](13-show-more-link.png) | shared · Show the first items, with a link that reveals the rest. · Items card | additional generated row |

## Reused unchanged

Reference 2 rows. Generated 5 rows.

| Reference part | Reference row | Generated part | Generated row | Match |
| --- | --- | --- | --- | --- |
| [List item row](../../reference/list-detail/item-row.png) | — | [List item row](7-list-item-row.png) | shared · Items card | same registered ID, same crop |
| [Card frame](../../reference/list-detail/card-frame.png) | shared · Progress section, Agents that can add, Settings list | [Section heading](4-section-heading.png) | shared · Items card, Progress card, Tracking card, Agents card | same registered ID, different crop |
| [Label and value pair](../../reference/list-detail/detail-list.png) | shared · Settings row | [Setting row](18-setting-row.png) | — | same registered ID, different crop |
| — | — | [Status chip](9-status-chip.png) | shared · List item row | additional generated row |
| — | — | [Action button](2-action-button.png) | shared · List summary actions, Add item row | additional generated row |
| — | — | [Text input](6-text-input.png) | shared · Add item row | additional generated row |

## Shared components

Reference 11 rows. Generated 13 rows.

| Reference part | Reference row | Generated part | Generated row | Match |
| --- | --- | --- | --- | --- |
| [List item row](../../reference/list-detail/item-row.png) | existing / adapt · List detail page | [List item row](7-list-item-row.png) | existing / reuse · Items card | same registered ID, same crop |
| [Add agent button](../../reference/list-detail/add-agent.png) | new · Agents that can add | — | — | — |
| [Add item input](../../reference/list-detail/add-item.png) | new · List detail page | [Add item row](5-add-item-row.png) | — | same crop bytes |
| [Agent chip](../../reference/list-detail/agent-chip.png) | new · Agents that can add | [Agent chip](21-agent-chip.png) | new · Agents card | same crop bytes |
| [Progress bar](../../reference/list-detail/progress-bar.png) | new · Progress section | [Progress meter](16-progress-meter.png) | new · Progress card | same crop bytes |
| [Section heading](../../reference/list-detail/section-heading.png) | new · List detail page, Progress section, Agents that can add, Settings list | — | — | — |
| [Setting toggle](../../reference/list-detail/tracking-toggle.png) | new · Tracking section | [Toggle switch](19-toggle-switch.png) | new · Tracking card | same crop bytes |
| [Settings list](../../reference/list-detail/settings-list.png) | new · Tracking section | — | — | — |
| [Settings row](../../reference/list-detail/settings-row.png) | new · Tracking section, Settings list | — | — | — |
| [Card frame](../../reference/list-detail/card-frame.png) | existing / reuse · Progress section, Agents that can add, Settings list | [Section heading](4-section-heading.png) | existing / reuse · Items card, Progress card, Tracking card, Agents card | same registered ID, different crop |
| [Label and value pair](../../reference/list-detail/detail-list.png) | existing / reuse · Settings row | [Setting row](18-setting-row.png) | existing / adapt · Tracking card | same registered ID, different crop |
| — | — | [Icon delete button](10-icon-delete-button.png) | new · List item row | additional generated row |
| — | — | [Item check box](8-item-check-box.png) | new · List item row | additional generated row |
| — | — | [Text link](12-text-link.png) | new · Done subheader, Show more link, Tracking card | additional generated row |
| — | — | [Show more link](13-show-more-link.png) | existing / adapt · Items card | additional generated row |
| — | — | [Status chip](9-status-chip.png) | existing / reuse · List item row | additional generated row |
| — | — | [Action button](2-action-button.png) | existing / reuse · List summary actions, Add item row | additional generated row |
| — | — | [Text input](6-text-input.png) | existing / reuse · Add item row | additional generated row |

## Non-visual modules

17 registered modules appear in both plans. The generated plan adds 1 and omits 0.

| Reference module | Responsibility, users and status | Generated module | Responsibility, users and status |
| --- | --- | --- | --- |
| Lists data | Calculates list counts, completion, due labels and recent activity. · List detail page, List detail sidebar, List item row, List detail helpers, List item row logic · reuse | Lists model | Projects list state into progress counts, Home tracking, due reminders and agent selection for the page. · List detail page, List detail sidebar, List item row, List detail helpers, Item row helpers, HubListDetailPage, HubListDetailSidebar, HubListItemRow, Hub lists client, Item reducer, HubListsSection, Lists model, Lists actions, Lists client types, Mock lists store, R2 lists store, Lists store interface, listsApiSchema, Lists reducer, Lists mock fixtures · reuse |
| Scope types | Defines the Work, Personal and Both choices. · Lists data · reuse | Scope types | Type file for the hub scope. Nothing on this screen uses it. · Lists model, hubLists · reuse |
| Calendar helpers | Matches a list to a scope and formats due dates in Lisbon time. · List detail helpers, Lists data · reuse | Calendar model | Calendar logic. Nothing on this screen uses it. · List detail helpers, Lists model, hubListDetailHelpers, hubLists · reuse |
| Calendar types | Defines the dates, areas and reminder entries used by the date helpers. · Lists data, Calendar helpers · reuse | Calendar model types | Type file for calendar data. Nothing on this screen uses it. · Lists model, Calendar model, hubCalendarModel, hubLists · reuse |
| Lists client | Loads the current list snapshot, caches offline reads and sends edits. · Lists section · reuse | Hub lists client | Live path: keeps the open list in sync with the REST snapshot, with revision checks and offline cache. · HubHome · reuse |
| Lists client types | Defines the snapshot, connection state and mutation callbacks. · Lists client · reuse | Lists client types | Type definitions for the client inputs, response state and updates behind this page's data. · Hub lists client · reuse |
| List actions | Turns create, update and undo requests into list mutations. · Lists client · reuse | Lists actions | Turns add, tick, reorder and delete into store mutation requests. · Hub lists client · reuse |
| Lists API | Reads the signed-in owner’s snapshot and sends writes to the selected store. · Lists client · reuse | Lists HTTP route | Live path: reads and changes the signed-in owner's list snapshot that this page shows. · Lists model · reuse |
| Saved lists store | Reads and saves versioned snapshots in R2 on the live path. · Lists API · reuse | R2 lists store | Live path: saves each owner's private list snapshot and checks revisions on item changes. · listsApiHandlers · reuse |
| Mock lists store | Serves the same snapshot and actions in mock mode. · Lists API · reuse | Mock lists store | Mock path: serves in-memory owner-specific list snapshots and mutations for this page. · listsApiHandlers · reuse |
| Lists store types | Defines the read and write interface shared by both stores. · Lists API, Saved lists store, Mock lists store · reuse | Lists store interface | Defines the owner-scoped store contract, config and error kinds shared by mock and live stores. · listsApiHandlers, Mock lists store, R2 lists store, Lists store error translation, listsApiHandlers.types · reuse |
| Lists storage errors | Reports conflicting revisions, rejected changes and storage failures. · Lists API, Saved lists store, Mock lists store · reuse | Lists store error translation | Turns permission and lookup errors from item edits into HTTP error kinds. · listsApiHandlers, Mock lists store, R2 lists store, Lists store interface · reuse |
| List changes | Applies list creation, edits, tracking and undo to a snapshot. · Saved lists store, Mock lists store · reuse | Lists reducer | Applies owner or agent actions to the snapshot under permission rules, in both mock and live stores. · Mock lists store, R2 lists store · reuse |
| List item changes | Updates items and calculates the next list snapshot. · List changes · reuse | Item reducer | Applies item edits, completion, ordering and receipts to a copy of the snapshot. · Lists reducer · reuse |
| List permission errors | Describes rejected list edits when the actor lacks permission. · List changes, List item changes · reuse | List permission error | Carries the permission, lookup or invalid-input code for rejected item changes. · Lists store error translation, Item reducer · reuse |
| List detail helpers | Groups items, delays completion, restores ordering and prepares agent controls. · List detail page, List detail sidebar · reuse | List detail helpers | Works out the page state: item split, completion delay, undo toast, ordering and agent controls. · List detail page, List detail sidebar, HubListDetailPage, HubListDetailSidebar · reuse |
| List item row logic | Shows item attribution and handles keyboard, swipe and editing actions. · List item row · reuse | Item row helpers | Works out attribution text and turns keyboard, edit and swipe input into row actions. · List item row, HubListItemRow · reuse |
| — | — | Lists mock fixtures | Mock path: builds the fixed snapshot with the items, Family and Chores agents and due dates. · Mock lists store · reuse |

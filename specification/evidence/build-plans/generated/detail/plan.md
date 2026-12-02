# HubListDetailPage

Generated from `designs/lists/ListDesktop.html` by `claude-sonnet-5-5` at medium effort. The provider reported $0.056350 for 0.274 model minutes. The build estimate in the CLI output applies to future implementation.

[Verbatim CLI output](plan.txt) · [Run and crop evidence](run.json) · [Model receipt](model.log)

## Will build

| Part | Kind | What changes | Used by | Image |
| --- | --- | --- | --- | --- |
| List detail page | page part | Lay out the list summary, actions, items card and sidebar; own add, complete, reorder and delete state. | Target page | [View crop](0-list-detail-page.png) |
| Add item row | page-specific | Take new item text and add it on Add. | Items card | [View crop](5-add-item-row.png) |
| Agents card | page-specific | Show allowed agents as removable chips, an add agent chip and a note. | List detail sidebar | [View crop](20-agents-card.png) |
| Done subheader | page-specific | Show the done count and the Clear done link. | Items card | [View crop](11-done-subheader.png) |
| Items card | page-specific | Group the open items, the add row, the done items, clear done and show more. | List detail page | [View crop](3-items-card.png) |
| List summary actions | page-specific | Show the scope, item count and items left, with edit and delete list actions. | List detail page | [View crop](1-list-summary-actions.png) |
| Progress card | page-specific | Show the done count, progress bar and last change. | List detail sidebar | [View crop](15-progress-card.png) |
| Tracking card | page-specific | Show Home toggle, due date and reminder, and link to change the date. | List detail sidebar | [View crop](17-tracking-card.png) |
| List detail sidebar | page-specific | Stack the progress, tracking and agents cards. | List detail page | [View crop](14-list-detail-sidebar.png) |
| Agent chip | shared | Show an agent avatar and name with a remove control. | Agents card | [View crop](21-agent-chip.png) |
| Icon delete button | shared | Icon-only button that deletes the hovered item. | List item row | [View crop](10-icon-delete-button.png) |
| Item check box | shared | Toggle an item's done state with a check mark. | List item row | [View crop](8-item-check-box.png) |
| Progress meter | shared | Draw a bar filled to the share of items done. | Progress card | [View crop](16-progress-meter.png) |
| Text link | shared | Inline text link action for clear done, show more and change the date. | Done subheader, Show more link, Tracking card | [View crop](12-text-link.png) |
| Toggle switch | shared | Switch for showing the list on Home. | Tracking card | [View crop](19-toggle-switch.png) |
| Show more link | shared | Show the first items, with a link that reveals the rest. | Items card | [View crop](13-show-more-link.png) |
| Setting row | shared | Show a title and hint with a toggle or value. | Tracking card | [View crop](18-setting-row.png) |

## Reused unchanged

| Part | Kind | Used by | Image |
| --- | --- | --- | --- |
| Section heading | shared | Items card, Progress card, Tracking card, Agents card | [View crop](4-section-heading.png) |
| Status chip | shared | List item row | [View crop](9-status-chip.png) |
| List item row | shared | Items card | [View crop](7-list-item-row.png) |
| Action button | shared | List summary actions, Add item row | [View crop](2-action-button.png) |
| Text input | shared | Add item row | [View crop](6-text-input.png) |

## Shared components

| Part | Status | Used by | Image |
| --- | --- | --- | --- |
| Agent chip | new | Agents card | [View crop](21-agent-chip.png) |
| Icon delete button | new | List item row | [View crop](10-icon-delete-button.png) |
| Item check box | new | List item row | [View crop](8-item-check-box.png) |
| Progress meter | new | Progress card | [View crop](16-progress-meter.png) |
| Text link | new | Done subheader, Show more link, Tracking card | [View crop](12-text-link.png) |
| Toggle switch | new | Tracking card | [View crop](19-toggle-switch.png) |
| Show more link | existing / adapt | Items card | [View crop](13-show-more-link.png) |
| Section heading | existing / reuse | Items card, Progress card, Tracking card, Agents card | [View crop](4-section-heading.png) |
| Status chip | existing / reuse | List item row | [View crop](9-status-chip.png) |
| List item row | existing / reuse | Items card | [View crop](7-list-item-row.png) |
| Action button | existing / reuse | List summary actions, Add item row | [View crop](2-action-button.png) |
| Text input | existing / reuse | Add item row | [View crop](6-text-input.png) |
| Setting row | existing / adapt | Tracking card | [View crop](18-setting-row.png) |

## Non-visual modules

| Module | What it does | Used by | Status |
| --- | --- | --- | --- |
| List detail helpers | Works out the page state: item split, completion delay, undo toast, ordering and agent controls. | List detail page, List detail sidebar, List detail page, List detail sidebar | reuse |
| Lists model | Projects list state into progress counts, Home tracking, due reminders and agent selection for the page. | List detail page, List detail sidebar, List item row, List detail helpers, Item row helpers, List detail page, List detail sidebar, List item row, Hub lists client, Item reducer, Lists section, Lists model, Lists actions, Lists client types, Mock lists store, R2 lists store, Lists store interface, Lists api schema, Lists reducer, Lists mock fixtures | reuse |
| Item row helpers | Works out attribution text and turns keyboard, edit and swipe input into row actions. | List item row, List item row | reuse |
| Calendar model | Calendar logic. Nothing on this screen uses it. | List detail helpers, Lists model, List detail helpers, Lists | reuse |
| Calendar model types | Type file for calendar data. Nothing on this screen uses it. | Lists model, Calendar model, Calendar model, Lists | reuse |
| Scope types | Type file for the hub scope. Nothing on this screen uses it. | Lists model, Lists | reuse |
| Lists HTTP route | Live path: reads and changes the signed-in owner's list snapshot that this page shows. | Lists model | reuse |
| Lists client types | Type definitions for the client inputs, response state and updates behind this page's data. | Hub lists client | reuse |
| Hub lists client | Live path: keeps the open list in sync with the REST snapshot, with revision checks and offline cache. | Home | reuse |
| Mock lists store | Mock path: serves in-memory owner-specific list snapshots and mutations for this page. | Lists api handlers | reuse |
| R2 lists store | Live path: saves each owner's private list snapshot and checks revisions on item changes. | Lists api handlers | reuse |
| Lists store error | Turns permission and lookup errors from item | Lists api handlers, Mock lists store, R2 | reuse |
| translation | edits into HTTP error kinds. | lists store, Lists store interface |  |
| Lists store interface | Defines the owner-scoped store contract, config and error kinds shared by mock and live stores. | Lists api handlers, Mock lists store, R2 lists store, Lists store error translation, Lists api handlers.types | reuse |
| Lists mock fixtures | Mock path: builds the fixed snapshot with the items, Family and Chores agents and due dates. | Mock lists store | reuse |
| List permission error | Carries the permission, lookup or invalid-input code for rejected item changes. | Lists store error translation, Item reducer | reuse |
| Lists actions | Turns add, tick, reorder and delete into store mutation requests. | Hub lists client | reuse |
| Item reducer | Applies item edits, completion, ordering and receipts to a copy of the snapshot. | Lists reducer | reuse |
| Lists reducer | Applies owner or agent actions to the snapshot under permission rules, in both mock and live stores. | Mock lists store, R2 lists store | reuse |

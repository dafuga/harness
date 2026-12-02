# HubListsPage comparison

[Generated plan](plan.md) · [Reference output](../../reference/index-plan.txt)

Each row below compares the original row and its generated counterpart, including ownership, behavior and callers. Matching uses the same registered ID first, then unique identical PNG bytes. A matching picture identifies a visible region and can still represent a different proposed component. A dash indicates no match by either rule.

## Will build

Reference 4 rows. Generated 7 rows.

| Reference part | Reference row | Generated part | Generated row | Match |
| --- | --- | --- | --- | --- |
| [Lists index page](../../reference/lists-index/lists-index.png) | page part · Show the scoped list summary above the card grid. · Target page | [Lists page](0-lists-page.png) | page part · Lay out the scoped Lists index with its summary bar, new list action and grid of list cards. · Target page | same registered ID, same crop |
| [List grid](../../reference/lists-index/grid.png) | page-specific · Lay out the visible cards in reading order for this scope. · Lists index page | [List card grid](3-list-card-grid.png) | page-specific · Three-column grid of list cards, one per visible list in the selected scope. · Lists page | same crop bytes |
| [Lists summary](../../reference/lists-index/summary.png) | page-specific · Show list, Home and remaining-item counts beside New list. · Lists index page | [Lists summary bar](1-lists-summary-bar.png) | page-specific · Shows the count summary text (lists, on Home, items left) and holds the new list action on the right. · Lists page | same crop bytes |
| [List card](../../reference/lists-index/list-card.png) | shared · Open one list from its title, progress, tags and recent activity. · List grid | [List card](4-list-card.png) | — | same registered ID, same crop |
| [New list button](../../reference/lists-index/new-list.png) | — | [New list button](2-new-list-button.png) | shared · Link-style button that opens the new list dialog. · Lists page, Lists summary bar | same crop bytes |
| [Progress bar](../../reference/lists-index/progress.png) | — | [Progress meter](6-progress-meter.png) | shared · Track with fill bar and a done-count label, which is full when all items are done. · List card | same crop bytes |
| — | — | [Home tracking chip](8-home-tracking-chip.png) | shared · Quiet chip marking that the list is tracked on Home. · List card | additional generated row |
| — | — | [New items dot](9-new-items-dot.png) | shared · Small dot that marks new items beside the recent-activity text. · List card | additional generated row |

## Reused unchanged

Reference 6 rows. Generated 3 rows.

| Reference part | Reference row | Generated part | Generated row | Match |
| --- | --- | --- | --- | --- |
| [List card](../../reference/lists-index/list-card.png) | — | [List card](4-list-card.png) | shared · List card grid | same registered ID, same crop |
| [Card frame](../../reference/lists-index/card-frame.png) | shared · List card | — | — | — |
| [Status chip](../../reference/lists-index/status-chip.png) | shared · List card | [Due chip](5-due-chip.png) | shared · List card | same registered ID, same crop |
| [Area tag](../../reference/lists-index/area-tag.png) | shared · List card | [Scope tag](7-scope-tag.png) | shared · List card | same registered ID, same crop |
| [New list button](../../reference/lists-index/new-list.png) | shared · Lists summary | [New list button](2-new-list-button.png) | — | same crop bytes |
| [Progress bar](../../reference/lists-index/progress.png) | shared / planned · List card | [Progress meter](6-progress-meter.png) | — | same crop bytes |
| [Section heading](../../reference/lists-index/section-heading.png) | shared / planned · List card | — | — | — |

## Shared components

Reference 7 rows. Generated 7 rows.

| Reference part | Reference row | Generated part | Generated row | Match |
| --- | --- | --- | --- | --- |
| [List card](../../reference/lists-index/list-card.png) | existing / adapt · List grid | [List card](4-list-card.png) | existing / reuse · List card grid | same registered ID, same crop |
| [Card frame](../../reference/lists-index/card-frame.png) | existing / reuse · List card | — | — | — |
| [Status chip](../../reference/lists-index/status-chip.png) | existing / reuse · List card | [Due chip](5-due-chip.png) | existing / reuse · List card | same registered ID, same crop |
| [Area tag](../../reference/lists-index/area-tag.png) | existing / reuse · List card | [Scope tag](7-scope-tag.png) | existing / reuse · List card | same registered ID, same crop |
| [New list button](../../reference/lists-index/new-list.png) | existing / reuse · Lists summary | [New list button](2-new-list-button.png) | new · Lists page, Lists summary bar | same crop bytes |
| [Progress bar](../../reference/lists-index/progress.png) | planned reuse · List card | [Progress meter](6-progress-meter.png) | new · List card | same crop bytes |
| [Section heading](../../reference/lists-index/section-heading.png) | planned reuse · List card | — | — | — |
| — | — | [Home tracking chip](8-home-tracking-chip.png) | new · List card | additional generated row |
| — | — | [New items dot](9-new-items-dot.png) | new · List card | additional generated row |

## Non-visual modules

15 registered modules appear in both plans. The generated plan adds 1 and omits 0.

| Reference module | Responsibility, users and status | Generated module | Responsibility, users and status |
| --- | --- | --- | --- |
| Lists data | Calculates list counts, completion, due labels and recent activity. · Lists index page, List card · reuse | Lists projection | Projects list state into the scoped summaries, Home tracking, due chips and card text shown on the page. · Lists page, List card, HubListsPage, HubListCard, Lists client implementation, List item reducer, HubListsSection, Lists projection, Lists actions adapter, Lists client types, Mock lists store, Live lists store, Lists store contract, listsApiSchema, Lists reducer, Mock lists fixtures · reuse |
| Scope types | Defines the Work, Personal and Both choices. · Lists index page, List card, Lists data · reuse | Scope types | Type file for the selected Home or list scope. It has no traced caller on this screen. · Lists page, List card, Lists projection, HubListCard, HubListsPage, hubLists · reuse |
| Calendar helpers | Matches a list to a scope and formats due dates in Lisbon time. · Lists index page, Lists data · reuse | Calendar model implementation | Calendar model code. It has no traced use on this screen. · Lists page, Lists projection, HubListsPage, hubLists · reuse |
| Calendar types | Defines the dates, areas and reminder entries used by the date helpers. · Calendar helpers, Lists data · reuse | Calendar model types | Type file for calendar models. It has no traced use on this screen. · Calendar model implementation, Lists projection, hubCalendarModel, hubLists · reuse |
| Lists client | Loads the current list snapshot, caches offline reads and sends edits. · Lists section · reuse | Lists client implementation | Keeps the displayed lists in sync with the REST snapshot, with revision checks, offline cache and refresh events. · HubHome · reuse |
| Lists client types | Defines the snapshot, connection state and mutation callbacks. · Lists client · reuse | Lists client types | Type definitions for the client inputs, response state and updates behind the Lists index. · Lists client implementation · reuse |
| List actions | Turns create, update and undo requests into list mutations. · Lists client · reuse | Lists actions adapter | Turns user-facing list actions into shared store mutation requests. · Lists client implementation · reuse |
| Lists API | Reads the signed-in owner’s snapshot and sends writes to the selected store. · Lists client · reuse | Lists HTTP route | Live path: reads and mutates the signed-in owner's Lists snapshot that fills the index over HTTP. · Lists projection · reuse |
| Saved lists store | Reads and saves versioned snapshots in R2 on the live path. · Lists API · reuse | Live lists store | Live path: persists one private Lists snapshot per owner and checks revisions on mutation. · listsApiHandlers · reuse |
| Mock lists store | Serves the same snapshot and actions in mock mode. · Lists API · reuse | Mock lists store | Mock path: serves deterministic in-memory Lists snapshots and mutations for mock sessions. · listsApiHandlers · reuse |
| Lists store types | Defines the read and write interface shared by both stores. · Lists API, Saved lists store, Mock lists store · reuse | Lists store contract | Type file defining the owner-scoped store interface, configuration and error kinds. · listsApiHandlers, Mock lists store, Live lists store, Lists store error translation, listsApiHandlers.types · reuse |
| Lists storage errors | Reports conflicting revisions, rejected changes and storage failures. · Lists API, Saved lists store, Mock lists store · reuse | Lists store error translation | Maps permission and lookup errors to the error kinds returned by the Lists HTTP route. · listsApiHandlers, Mock lists store, Live lists store, Lists store contract · reuse |
| List changes | Applies list creation, edits, tracking and undo to a snapshot. · Saved lists store, Mock lists store · reuse | Lists reducer | Applies owner or agent actions to an immutable snapshot under permission rules, in both mock and live stores. · Mock lists store, Live lists store · reuse |
| List item changes | Updates items and calculates the next list snapshot. · List changes · reuse | List item reducer | Applies item edits, completion and ordering to a snapshot, which changes the progress counts shown. · Lists reducer · reuse |
| List permission errors | Describes rejected list edits when the actor lacks permission. · List changes, List item changes · reuse | Lists permission error | Carries permission, lookup or invalid-input codes with a readable message for failed list changes. · Lists store error translation, List item reducer · reuse |
| — | — | Mock lists fixtures | Mock path: builds the fixed sample lists, with progress and dates, from the mock clock. · Mock lists store · reuse |

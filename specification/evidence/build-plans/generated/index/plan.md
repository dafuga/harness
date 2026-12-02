# HubListsPage

Generated from `designs/lists/ListsDesktop.html` by `claude-sonnet-5-5` at medium effort. The provider reported $0.049676 for 0.236 model minutes. The build estimate in the CLI output applies to future implementation.

[Verbatim CLI output](plan.txt) · [Run and crop evidence](run.json) · [Model receipt](model.log)

## Will build

| Part | Kind | What changes | Used by | Image |
| --- | --- | --- | --- | --- |
| Lists page | page part | Lay out the scoped Lists index with its summary bar, new list action and grid of list cards. | Target page | [View crop](0-lists-page.png) |
| List card grid | page-specific | Three-column grid of list cards, one per visible list in the selected scope. | Lists page | [View crop](3-list-card-grid.png) |
| Lists summary bar | page-specific | Shows the count summary text (lists, on Home, items left) and holds the new list action on the right. | Lists page | [View crop](1-lists-summary-bar.png) |
| Home tracking chip | shared | Quiet chip marking that the list is tracked on Home. | List card | [View crop](8-home-tracking-chip.png) |
| New items dot | shared | Small dot that marks new items beside the recent-activity text. | List card | [View crop](9-new-items-dot.png) |
| New list button | shared | Link-style button that opens the new list dialog. | Lists page, Lists summary bar | [View crop](2-new-list-button.png) |
| Progress meter | shared | Track with fill bar and a done-count label, which is full when all items are done. | List card | [View crop](6-progress-meter.png) |

## Reused unchanged

| Part | Kind | Used by | Image |
| --- | --- | --- | --- |
| Due chip | shared | List card | [View crop](5-due-chip.png) |
| Scope tag | shared | List card | [View crop](7-scope-tag.png) |
| List card | shared | List card grid | [View crop](4-list-card.png) |

## Shared components

| Part | Status | Used by | Image |
| --- | --- | --- | --- |
| Home tracking chip | new | List card | [View crop](8-home-tracking-chip.png) |
| New items dot | new | List card | [View crop](9-new-items-dot.png) |
| New list button | new | Lists page, Lists summary bar | [View crop](2-new-list-button.png) |
| Progress meter | new | List card | [View crop](6-progress-meter.png) |
| Due chip | existing / reuse | List card | [View crop](5-due-chip.png) |
| Scope tag | existing / reuse | List card | [View crop](7-scope-tag.png) |
| List card | existing / reuse | List card grid | [View crop](4-list-card.png) |

## Non-visual modules

| Module | What it does | Used by | Status |
| --- | --- | --- | --- |
| Calendar model | Calendar model code. It has no traced use on | Lists page, Lists projection, Lists page, | reuse |
| implementation | this screen. | Lists |  |
| Lists projection | Projects list state into the scoped summaries, Home tracking, due chips and card text shown on the page. | Lists page, List card, Lists page, List card, Lists client implementation, List item reducer, Lists section, Lists projection, Lists actions adapter, Lists client types, Mock lists store, Live lists store, Lists store contract, Lists api schema, Lists reducer, Mock lists fixtures | reuse |
| Scope types | Type file for the selected Home or list scope. It has no traced caller on this screen. | Lists page, List card, Lists projection, List card, Lists page, Lists | reuse |
| Calendar model types | Type file for calendar models. It has no traced use on this screen. | Calendar model implementation, Lists projection, Calendar model, Lists | reuse |
| Lists HTTP route | Live path: reads and mutates the signed-in owner's Lists snapshot that fills the index over HTTP. | Lists projection | reuse |
| Lists client types | Type definitions for the client inputs, response state and updates behind the Lists index. | Lists client implementation | reuse |
| Lists client | Keeps the displayed lists in sync with the | Home | reuse |
| implementation | REST snapshot, with revision checks, offline cache and refresh events. |  |  |
| Mock lists store | Mock path: serves deterministic in-memory Lists snapshots and mutations for mock sessions. | Lists api handlers | reuse |
| Live lists store | Live path: persists one private Lists snapshot per owner and checks revisions on mutation. | Lists api handlers | reuse |
| Lists store error | Maps permission and lookup errors to the | Lists api handlers, Mock lists store, Live | reuse |
| translation | error kinds returned by the Lists HTTP route. | lists store, Lists store contract |  |
| Lists store contract | Type file defining the owner-scoped store interface, configuration and error kinds. | Lists api handlers, Mock lists store, Live lists store, Lists store error translation, Lists api handlers.types | reuse |
| Mock lists fixtures | Mock path: builds the fixed sample lists, with progress and dates, from the mock clock. | Mock lists store | reuse |
| Lists permission error | Carries permission, lookup or invalid-input codes with a readable message for failed list changes. | Lists store error translation, List item reducer | reuse |
| Lists actions adapter | Turns user-facing list actions into shared store mutation requests. | Lists client implementation | reuse |
| List item reducer | Applies item edits, completion and ordering to a snapshot, which changes the progress counts shown. | Lists reducer | reuse |
| Lists reducer | Applies owner or agent actions to an immutable snapshot under permission rules, in both mock and live stores. | Mock lists store, Live lists store | reuse |

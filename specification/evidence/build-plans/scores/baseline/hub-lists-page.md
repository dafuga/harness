# HubListsPage plan comparison

| Input | Build revision | Source revision | Artboard | Artboard blob |
| --- | --- | --- | --- | --- |
| Handwritten reference | 0e876f9f5509ea84dda6e123c82c801bebf4474b | fdd1a10f7a9a24fbb43ba8b2e2e7aac09e134a03 | designs/lists/ListsDesktop.html | 482b61724b6ce8077ab1cf4a032f0d1226d75b50 |
| Generated plan | ac6a666118b486f3afd1b7a450f1fcefe2316b1c | fdd1a10f7a9a24fbb43ba8b2e2e7aac09e134a03 | designs/lists/ListsDesktop.html | 482b61724b6ce8077ab1cf4a032f0d1226d75b50 |

| Inventory | Found | Missed | Extra |
| --- | --- | --- | --- |
| Visual parts | 3 | 7 | 7 |
| Visual uses | 1 | 8 | 8 |
| Non-visual modules | 15 | 0 | 6 |
| Non-visual uses | 19 | 7 | 50 |

| Matched visual parts | Result |
| --- | --- |
| Shared or page-specific agrees | 3/3 |
| Build status agrees | 2/3 |
| Comparable crops / reference parts | 3/10 |
| Mean intersection over union of comparable crops | 0.979 |

## Data, main and shared components

| Step scope in the rendered plan | Found | Missed | Extra | Reuse agreement |
| --- | --- | --- | --- | --- |
| 1. Data | 15 | 0 | 6 | 15/15 |
| 2. Main | 1 | 2 | 2 | 1/1 |
| 3. Shared | 2 | 5 | 5 | 1/2 |

Reuse agreement compares unchanged or planned reuse against work (build or adapt) among identities found in the same scope. A misplaced identity is missed in its reference scope and extra in its generated scope. These counts describe the assembled plan, including data added by registry traversal.

Visual parts match by unit ID first. Distinct proposed IDs can match by a unique, equal name (ignoring case and whitespace). Non-visual modules match by unit ID. Each uses edge runs from caller to dependency.

## Visual parts

| Result | Reference part | Generated part | Ownership (ref → gen) | Status (ref → gen) | Crop IoU |
| --- | --- | --- | --- | --- | --- |
| found | Lists index page (reports.component.projects-sessions-hub-home-hub-lists-page) | Hub lists page (reports.component.projects-sessions-hub-home-hub-lists-page) | page-specific | adapt | 1.000 |
| missed | Card frame (reports.component.explorer-ui-explorer-kit-card) | — | shared → — | reuse → — | unmatched part |
| found | Status chip (reports.component.explorer-ui-explorer-kit-pill) | Due chip (reports.component.explorer-ui-explorer-kit-pill) | shared | reuse → adapt | 0.938 |
| missed | Area tag (reports.component.projects-sessions-hub-home-hub-area-tag) | — | shared → — | reuse → — | unmatched part |
| found | List card (reports.component.projects-sessions-hub-home-hub-list-card) | List card (reports.component.projects-sessions-hub-home-hub-list-card) | shared | adapt | 0.999 |
| missed | List grid (reports.component.projects-sessions-hub-home-lists-page-card-grid) | — | page-specific → — | build → — | unmatched part |
| missed | Lists summary (reports.component.projects-sessions-hub-home-lists-page-summary) | — | page-specific → — | build → — | unmatched part |
| missed | New list button (reports.component.shared-primitives-atoms-html-button) | — | shared → — | reuse → — | unmatched part |
| missed | Progress bar (reports.component.shared-primitives-progress-bar) | — | shared → — | planned reuse → — | unmatched part |
| missed | Section heading (reports.component.shared-primitives-section-heading) | — | shared → — | planned reuse → — | unmatched part |
| extra | — | Home tracking chip (component.home-tracking-chip) | — → shared | — → build | unmatched part |
| extra | — | List card grid (component.list-card-grid) | — → page-specific | — → build | unmatched part |
| extra | — | Lists summary bar (component.lists-summary-bar) | — → page-specific | — → build | unmatched part |
| extra | — | New items dot (component.new-items-dot) | — → shared | — → build | unmatched part |
| extra | — | New list button (component.new-list-button) | — → shared | — → build | unmatched part |
| extra | — | Progress meter (component.progress-meter) | — → shared | — → build | unmatched part |
| extra | — | Scope label (component.scope-label) | — → shared | — → build | unmatched part |

Crop IoU measures the intersection area divided by the union area in artboard CSS pixels. Identical rectangles score 1 and disjoint rectangles score 0. The mean includes comparable pairs only.

## Nearby crops for missed identities

For each missed identity with overlapping pixels, the table shows the closest generated rectangle, including ties. Multiple parts can occupy the same rectangle. These suggestions receive no identity or uses credit.

| Reference part | Closest generated part | Ownership (ref → gen) | Status (ref → gen) | Crop IoU |
| --- | --- | --- | --- | --- |
| Card frame | List card grid (component.list-card-grid) | shared → page-specific | reuse → build | 0.102 |
| Area tag | Scope label (component.scope-label) | shared | reuse → build | 0.994 |
| List grid | List card grid (component.list-card-grid) | page-specific | build | 1.000 |
| Lists summary | Lists summary bar (component.lists-summary-bar) | page-specific | build | 1.000 |
| New list button | New list button (component.new-list-button) | shared | reuse → build | 0.999 |
| Progress bar | Progress meter (component.progress-meter) | shared | planned reuse → build | 0.999 |
| Section heading | List card (reports.component.projects-sessions-hub-home-hub-list-card) | shared | planned reuse → adapt | 0.125 |

## Non-visual modules

| Result | Reference module | Generated module | Status (ref → gen) |
| --- | --- | --- | --- |
| found | Calendar helpers (reports.module.projects-sessions-hub-home-hub-calendar-model) | Calendar model (reports.module.projects-sessions-hub-home-hub-calendar-model) | reuse |
| found | Lists data (reports.module.projects-sessions-hub-home-hub-lists) | Lists projection (reports.module.projects-sessions-hub-home-hub-lists) | reuse |
| found | Scope types (reports.module.projects-sessions-hub-home-hub-scope-types) | Hub scope types (reports.module.projects-sessions-hub-home-hub-scope-types) | reuse |
| found | Calendar types (reports.module.projects-sessions-hub-home-hub-calendar-model-types) | Calendar model types (reports.module.projects-sessions-hub-home-hub-calendar-model-types) | reuse |
| found | Lists client (hub.function.projects-sessions-hub-lists-client) | Web lists client (hub.function.projects-sessions-hub-lists-client) | reuse |
| found | Lists client types (hub.function.projects-sessions-hub-lists-client-types) | Web lists client types (hub.function.projects-sessions-hub-lists-client-types) | reuse |
| found | List actions (reports.module.projects-sessions-hub-home-hub-lists-actions) | Lists action adapter (reports.module.projects-sessions-hub-home-hub-lists-actions) | reuse |
| found | Lists API (hub.endpoint.api-hub-lists) | Lists HTTP route (hub.endpoint.api-hub-lists) | reuse |
| found | Saved lists store (hub.module.projects-sessions-hub-lists-r2-store) | Persistent lists store (hub.module.projects-sessions-hub-lists-r2-store) | reuse |
| found | Mock lists store (hub.module.projects-sessions-hub-lists-mock-store) | Mock lists store (hub.module.projects-sessions-hub-lists-mock-store) | reuse |
| found | Lists store types (hub.module.projects-sessions-hub-lists-store-types) | Lists store contract (hub.module.projects-sessions-hub-lists-store-types) | reuse |
| found | Lists storage errors (hub.module.projects-sessions-hub-lists-store-error) | Lists store error translator (hub.module.projects-sessions-hub-lists-store-error) | reuse |
| found | List changes (reports.module.projects-sessions-hub-home-hub-lists-reducer) | Lists reducer (reports.module.projects-sessions-hub-home-hub-lists-reducer) | reuse |
| found | List item changes (reports.module.projects-sessions-hub-home-hub-lists-item-reducer) | List item reducer (reports.module.projects-sessions-hub-home-hub-lists-item-reducer) | reuse |
| found | List permission errors (reports.module.projects-sessions-hub-home-hub-list-permission-error) | List permission error (reports.module.projects-sessions-hub-home-hub-list-permission-error) | reuse |
| extra | — | Native lists cache bridge (desktop.function.projects-sessions-native-lists-bridge) | — → reuse |
| extra | — | Native lists client types (desktop.function.projects-sessions-native-lists-client-types) | — → reuse |
| extra | — | Native lists client (desktop.function.projects-sessions-native-lists-client) | — → reuse |
| extra | — | Mock list fixtures (hub.module.projects-sessions-lists-mock-fixtures) | — → reuse |
| extra | — | List detail helpers (reports.function.projects-sessions-hub-home-hub-list-detail-helpers) | — → reuse |
| extra | — | List item row helpers (reports.function.projects-sessions-hub-home-hub-list-item-row) | — → reuse |

## Uses differences

| Kind | Result | Caller | Dependency |
| --- | --- | --- | --- |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-card | reports.component.explorer-ui-explorer-kit-card |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-card | reports.component.projects-sessions-hub-home-hub-area-tag |
| Visual | missed | reports.component.projects-sessions-hub-home-lists-page-card-grid | reports.component.projects-sessions-hub-home-hub-list-card |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-lists-page | reports.component.projects-sessions-hub-home-lists-page-card-grid |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-lists-page | reports.component.projects-sessions-hub-home-lists-page-summary |
| Visual | missed | reports.component.projects-sessions-hub-home-lists-page-summary | reports.component.shared-primitives-atoms-html-button |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-card | reports.component.shared-primitives-progress-bar |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-card | reports.component.shared-primitives-section-heading |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-card | component.home-tracking-chip |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-lists-page | component.list-card-grid |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-lists-page | component.lists-summary-bar |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-card | component.new-items-dot |
| Visual | extra | component.lists-summary-bar | component.new-list-button |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-card | component.progress-meter |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-card | component.scope-label |
| Visual | extra | component.list-card-grid | reports.component.projects-sessions-hub-home-hub-list-card |
| Non-visual | missed | Lists section | hub.function.projects-sessions-hub-lists-client |
| Non-visual | missed | hub.function.projects-sessions-hub-lists-client | hub.endpoint.api-hub-lists |
| Non-visual | missed | hub.endpoint.api-hub-lists | hub.module.projects-sessions-hub-lists-r2-store |
| Non-visual | missed | hub.endpoint.api-hub-lists | hub.module.projects-sessions-hub-lists-mock-store |
| Non-visual | missed | hub.endpoint.api-hub-lists | hub.module.projects-sessions-hub-lists-store-types |
| Non-visual | missed | hub.endpoint.api-hub-lists | hub.module.projects-sessions-hub-lists-store-error |
| Non-visual | missed | reports.module.projects-sessions-hub-home-hub-lists-reducer | reports.module.projects-sessions-hub-home-hub-list-permission-error |
| Non-visual | extra | HubListsPage | reports.module.projects-sessions-hub-home-hub-calendar-model |
| Non-visual | extra | hubLists | reports.module.projects-sessions-hub-home-hub-calendar-model |
| Non-visual | extra | HubListsPage | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListCard | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListDetailPage | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListDueDialog | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubHomeListsCard | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.function.projects-sessions-hub-lists-client | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListDetailSidebar | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListItemRow | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.function.projects-sessions-hub-home-hub-list-detail-helpers | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-bridge | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists-item-reducer | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListsSection | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubNewListDialog | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-client | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists-actions | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-client-types | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.function.projects-sessions-hub-lists-client-types | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.function.projects-sessions-hub-home-hub-list-item-row | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-mock-store | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-r2-store | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-store-types | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | listsApiSchema | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists-reducer | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.module.projects-sessions-lists-mock-fixtures | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListCard | reports.module.projects-sessions-hub-home-hub-scope-types |
| Non-visual | extra | HubListsPage | reports.module.projects-sessions-hub-home-hub-scope-types |
| Non-visual | extra | hubLists | reports.module.projects-sessions-hub-home-hub-scope-types |
| Non-visual | extra | hubCalendarModel | reports.module.projects-sessions-hub-home-hub-calendar-model-types |
| Non-visual | extra | hubLists | reports.module.projects-sessions-hub-home-hub-calendar-model-types |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-client | desktop.function.projects-sessions-native-lists-bridge |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-client | desktop.function.projects-sessions-native-lists-client-types |
| Non-visual | extra | DesktopHome | desktop.function.projects-sessions-native-lists-client |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists | hub.endpoint.api-hub-lists |
| Non-visual | extra | HubHome | hub.function.projects-sessions-hub-lists-client |
| Non-visual | extra | listsApiHandlers | hub.module.projects-sessions-hub-lists-mock-store |
| Non-visual | extra | listsApiHandlers | hub.module.projects-sessions-hub-lists-r2-store |
| Non-visual | extra | listsApiHandlers | hub.module.projects-sessions-hub-lists-store-error |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-store-types | hub.module.projects-sessions-hub-lists-store-error |
| Non-visual | extra | listsApiHandlers | hub.module.projects-sessions-hub-lists-store-types |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-store-error | hub.module.projects-sessions-hub-lists-store-types |
| Non-visual | extra | listsApiHandlers.types | hub.module.projects-sessions-hub-lists-store-types |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-mock-store | hub.module.projects-sessions-lists-mock-fixtures |
| Non-visual | extra | HubListDetailPage | reports.function.projects-sessions-hub-home-hub-list-detail-helpers |
| Non-visual | extra | HubListDetailSidebar | reports.function.projects-sessions-hub-home-hub-list-detail-helpers |
| Non-visual | extra | HubListItemRow | reports.function.projects-sessions-hub-home-hub-list-item-row |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-store-error | reports.module.projects-sessions-hub-home-hub-list-permission-error |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-client | reports.module.projects-sessions-hub-home-hub-lists-actions |

| Input | SHA-256 |
| --- | --- |
| Reference plan | 3d8d8bce0bc4a76711d8eddc79642d647e27f6c5cf0aeb95ffa917d3843d0fab |
| Reference crop manifest | b54ecdb049fcffb084398d3eb72c3e37f94f78abc6119cb794c72598dc76e028 |
| Generator run | 24ebfecf44896e983e1011c31f8e1f348eb761422242e5b53ccda741892f1705 |

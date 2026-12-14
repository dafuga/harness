# HubListDetailPage plan comparison

| Input | Build revision | Source revision | Artboard | Artboard blob |
| --- | --- | --- | --- | --- |
| Handwritten reference | 0e876f9f5509ea84dda6e123c82c801bebf4474b | fdd1a10f7a9a24fbb43ba8b2e2e7aac09e134a03 | designs/lists/ListDesktop.html | bd3207a05cf340e38f492c41c2ba92e57d92cf08 |
| Generated plan | ac6a666118b486f3afd1b7a450f1fcefe2316b1c | fdd1a10f7a9a24fbb43ba8b2e2e7aac09e134a03 | designs/lists/ListDesktop.html | bd3207a05cf340e38f492c41c2ba92e57d92cf08 |

| Inventory | Found | Missed | Extra |
| --- | --- | --- | --- |
| Visual parts | 4 | 12 | 14 |
| Visual uses | 1 | 20 | 21 |
| Non-visual modules | 17 | 0 | 4 |
| Non-visual uses | 23 | 7 | 46 |

| Matched visual parts | Result |
| --- | --- |
| Shared or page-specific agrees | 4/4 |
| Build status agrees | 3/4 |
| Comparable crops / reference parts | 4/16 |
| Mean intersection over union of comparable crops | 0.997 |

## Data, main and shared components

| Step scope in the rendered plan | Found | Missed | Extra | Reuse agreement |
| --- | --- | --- | --- | --- |
| 1. Data | 17 | 0 | 4 | 17/17 |
| 2. Main | 2 | 3 | 5 | 2/2 |
| 3. Shared | 2 | 9 | 9 | 1/2 |

Reuse agreement compares unchanged or planned reuse against work (build or adapt) among identities found in the same scope. A misplaced identity is missed in its reference scope and extra in its generated scope. These counts describe the assembled plan, including data added by registry traversal.

Visual parts match by unit ID first. Distinct proposed IDs can match by a unique, equal name (ignoring case and whitespace). Non-visual modules match by unit ID. Each uses edge runs from caller to dependency.

## Visual parts

| Result | Reference part | Generated part | Ownership (ref → gen) | Status (ref → gen) | Crop IoU |
| --- | --- | --- | --- | --- | --- |
| found | HubListDetailPage (reports.component.projects-sessions-hub-home-hub-list-detail-page) | Hub list detail page (reports.component.projects-sessions-hub-home-hub-list-detail-page) | page-specific | adapt | 1.000 |
| missed | Card frame (reports.component.explorer-ui-explorer-kit-card) | — | shared → — | reuse → — | unmatched part |
| found | HubListDetailSidebar (reports.component.projects-sessions-hub-home-hub-list-detail-sidebar) | List detail sidebar (reports.component.projects-sessions-hub-home-hub-list-detail-sidebar) | page-specific | adapt | 0.999 |
| found | List item row (reports.component.projects-sessions-hub-home-hub-list-item-row) | List item row (reports.component.projects-sessions-hub-home-hub-list-item-row) | shared | adapt → reuse | 1.000 |
| missed | Agents that can add (reports.component.projects-sessions-hub-home-list-detail-page-agent-access-section) | — | page-specific → — | build → — | unmatched part |
| missed | Progress section (reports.component.projects-sessions-hub-home-list-detail-page-progress-section) | — | page-specific → — | build → — | unmatched part |
| missed | Tracking section (reports.component.projects-sessions-hub-home-list-detail-page-tracking-section) | — | page-specific → — | build → — | unmatched part |
| missed | Add agent button (reports.component.shared-primitives-add-agent-button) | — | shared → — | build → — | unmatched part |
| missed | Add item input (reports.component.shared-primitives-add-item-input) | — | shared → — | build → — | unmatched part |
| found by name | Agent chip (reports.component.shared-primitives-agent-chip) | Agent chip (component.agent-chip) | shared | build | 0.987 |
| missed | Label and value pair (reports.component.shared-primitives-detail-list) | — | shared → — | reuse → — | unmatched part |
| missed | Progress bar (reports.component.shared-primitives-progress-bar) | — | shared → — | build → — | unmatched part |
| missed | Section heading (reports.component.shared-primitives-section-heading) | — | shared → — | build → — | unmatched part |
| missed | Setting toggle (reports.component.shared-primitives-setting-toggle) | — | shared → — | build → — | unmatched part |
| missed | Settings list (reports.component.shared-primitives-settings-list) | — | shared → — | build → — | unmatched part |
| missed | Settings row (reports.component.shared-primitives-settings-row) | — | shared → — | build → — | unmatched part |
| extra | — | Action link (component.action-link) | — → shared | — → build | unmatched part |
| extra | — | Add item row (component.add-item-row) | — → shared | — → build | unmatched part |
| extra | — | Allowed agents (component.allowed-agents) | — → page-specific | — → build | unmatched part |
| extra | — | Card heading (component.card-heading) | — → shared | — → build | unmatched part |
| extra | — | Done subhead (component.done-subhead) | — → shared | — → build | unmatched part |
| extra | — | Items card (component.items-card) | — → page-specific | — → build | unmatched part |
| extra | — | List header actions (component.list-header-actions) | — → page-specific | — → build | unmatched part |
| extra | — | Progress meter (component.progress-meter) | — → shared | — → build | unmatched part |
| extra | — | Progress summary (component.progress-summary) | — → page-specific | — → build | unmatched part |
| extra | — | Setting row (component.setting-row) | — → shared | — → build | unmatched part |
| extra | — | Toggle switch (component.toggle-switch) | — → shared | — → build | unmatched part |
| extra | — | Tracking settings (component.tracking-settings) | — → page-specific | — → build | unmatched part |
| extra | — | Status chip (reports.component.explorer-ui-explorer-kit-pill) | — → shared | — → reuse | unmatched part |
| extra | — | Icon button (reports.component.shared-primitives-atoms-html-button) | — → shared | — → reuse | unmatched part |

Crop IoU measures the intersection area divided by the union area in artboard CSS pixels. Identical rectangles score 1 and disjoint rectangles score 0. The mean includes comparable pairs only.

## Nearby crops for missed identities

For each missed identity with overlapping pixels, the table shows the closest generated rectangle, including ties. Multiple parts can occupy the same rectangle. These suggestions receive no identity or uses credit.

| Reference part | Closest generated part | Ownership (ref → gen) | Status (ref → gen) | Crop IoU |
| --- | --- | --- | --- | --- |
| Card frame | Progress summary (component.progress-summary) | shared → page-specific | reuse → build | 0.669 |
| Agents that can add | Allowed agents (component.allowed-agents) | page-specific | build | 0.995 |
| Progress section | Progress summary (component.progress-summary) | page-specific | build | 0.669 |
| Tracking section | Tracking settings (component.tracking-settings) | page-specific | build | 0.998 |
| Add agent button | Allowed agents (component.allowed-agents) | shared → page-specific | build | 0.068 |
| Add item input | Add item row (component.add-item-row) | shared | build | 1.000 |
| Label and value pair | Tracking settings (component.tracking-settings) | shared → page-specific | reuse → build | 0.260 |
| Progress bar | Progress meter (component.progress-meter) | shared | build | 1.000 |
| Section heading | Card heading (component.card-heading) | shared | build | 1.000 |
| Setting toggle | Toggle switch (component.toggle-switch) | shared | build | 0.977 |
| Settings list | Tracking settings (component.tracking-settings) | shared → page-specific | build | 0.998 |
| Settings row | Setting row (component.setting-row) | shared | build | 0.993 |

## Non-visual modules

| Result | Reference module | Generated module | Status (ref → gen) |
| --- | --- | --- | --- |
| found | List detail helpers (reports.function.projects-sessions-hub-home-hub-list-detail-helpers) | List detail helpers (reports.function.projects-sessions-hub-home-hub-list-detail-helpers) | reuse |
| found | Lists data (reports.module.projects-sessions-hub-home-hub-lists) | Lists model (reports.module.projects-sessions-hub-home-hub-lists) | reuse |
| found | List item row logic (reports.function.projects-sessions-hub-home-hub-list-item-row) | List item row helpers (reports.function.projects-sessions-hub-home-hub-list-item-row) | reuse |
| found | Calendar helpers (reports.module.projects-sessions-hub-home-hub-calendar-model) | Calendar model (reports.module.projects-sessions-hub-home-hub-calendar-model) | reuse |
| found | Calendar types (reports.module.projects-sessions-hub-home-hub-calendar-model-types) | Calendar model types (reports.module.projects-sessions-hub-home-hub-calendar-model-types) | reuse |
| found | Scope types (reports.module.projects-sessions-hub-home-hub-scope-types) | Scope types (reports.module.projects-sessions-hub-home-hub-scope-types) | reuse |
| found | Lists client (hub.function.projects-sessions-hub-lists-client) | Hub lists client (hub.function.projects-sessions-hub-lists-client) | reuse |
| found | Lists client types (hub.function.projects-sessions-hub-lists-client-types) | Hub lists client types (hub.function.projects-sessions-hub-lists-client-types) | reuse |
| found | List actions (reports.module.projects-sessions-hub-home-hub-lists-actions) | List actions adapter (reports.module.projects-sessions-hub-home-hub-lists-actions) | reuse |
| found | Lists API (hub.endpoint.api-hub-lists) | Hub lists HTTP route (hub.endpoint.api-hub-lists) | reuse |
| found | Saved lists store (hub.module.projects-sessions-hub-lists-r2-store) | R2 lists store (hub.module.projects-sessions-hub-lists-r2-store) | reuse |
| found | Mock lists store (hub.module.projects-sessions-hub-lists-mock-store) | Mock lists store (hub.module.projects-sessions-hub-lists-mock-store) | reuse |
| found | Lists store types (hub.module.projects-sessions-hub-lists-store-types) | Lists store types (hub.module.projects-sessions-hub-lists-store-types) | reuse |
| found | Lists storage errors (hub.module.projects-sessions-hub-lists-store-error) | Lists store error translator (hub.module.projects-sessions-hub-lists-store-error) | reuse |
| found | List changes (reports.module.projects-sessions-hub-home-hub-lists-reducer) | Lists reducer (reports.module.projects-sessions-hub-home-hub-lists-reducer) | reuse |
| found | List item changes (reports.module.projects-sessions-hub-home-hub-lists-item-reducer) | Item reducer (reports.module.projects-sessions-hub-home-hub-lists-item-reducer) | reuse |
| found | List permission errors (reports.module.projects-sessions-hub-home-hub-list-permission-error) | List permission error (reports.module.projects-sessions-hub-home-hub-list-permission-error) | reuse |
| extra | — | Native lists storage bridge (desktop.function.projects-sessions-native-lists-bridge) | — → reuse |
| extra | — | Native lists client types (desktop.function.projects-sessions-native-lists-client-types) | — → reuse |
| extra | — | Native lists client (desktop.function.projects-sessions-native-lists-client) | — → reuse |
| extra | — | Mock list fixtures (hub.module.projects-sessions-lists-mock-fixtures) | — → reuse |

## Uses differences

| Kind | Result | Caller | Dependency |
| --- | --- | --- | --- |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-progress-section | reports.component.explorer-ui-explorer-kit-card |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-agent-access-section | reports.component.explorer-ui-explorer-kit-card |
| Visual | missed | reports.component.shared-primitives-settings-list | reports.component.explorer-ui-explorer-kit-card |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-detail-page | reports.component.projects-sessions-hub-home-hub-list-item-row |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | reports.component.projects-sessions-hub-home-list-detail-page-agent-access-section |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | reports.component.projects-sessions-hub-home-list-detail-page-progress-section |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | reports.component.projects-sessions-hub-home-list-detail-page-tracking-section |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-agent-access-section | reports.component.shared-primitives-add-agent-button |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-detail-page | reports.component.shared-primitives-add-item-input |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-agent-access-section | reports.component.shared-primitives-agent-chip |
| Visual | missed | reports.component.shared-primitives-settings-row | reports.component.shared-primitives-detail-list |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-progress-section | reports.component.shared-primitives-progress-bar |
| Visual | missed | reports.component.projects-sessions-hub-home-hub-list-detail-page | reports.component.shared-primitives-section-heading |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-progress-section | reports.component.shared-primitives-section-heading |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-agent-access-section | reports.component.shared-primitives-section-heading |
| Visual | missed | reports.component.shared-primitives-settings-list | reports.component.shared-primitives-section-heading |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-tracking-section | reports.component.shared-primitives-setting-toggle |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-tracking-section | reports.component.shared-primitives-settings-list |
| Visual | missed | reports.component.projects-sessions-hub-home-list-detail-page-tracking-section | reports.component.shared-primitives-settings-row |
| Visual | missed | reports.component.shared-primitives-settings-list | reports.component.shared-primitives-settings-row |
| Visual | extra | component.list-header-actions | component.action-link |
| Visual | extra | component.items-card | component.action-link |
| Visual | extra | component.tracking-settings | component.action-link |
| Visual | extra | component.add-item-row | component.action-link |
| Visual | extra | component.done-subhead | component.action-link |
| Visual | extra | component.items-card | component.add-item-row |
| Visual | extra | component.allowed-agents | reports.component.shared-primitives-agent-chip |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | component.allowed-agents |
| Visual | extra | component.items-card | component.card-heading |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | component.card-heading |
| Visual | extra | component.items-card | component.done-subhead |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-page | component.items-card |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-page | component.list-header-actions |
| Visual | extra | component.progress-summary | component.progress-meter |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | component.progress-summary |
| Visual | extra | component.tracking-settings | component.setting-row |
| Visual | extra | component.tracking-settings | component.toggle-switch |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | component.tracking-settings |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-item-row | reports.component.explorer-ui-explorer-kit-pill |
| Visual | extra | component.items-card | reports.component.projects-sessions-hub-home-hub-list-item-row |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-item-row | reports.component.shared-primitives-atoms-html-button |
| Non-visual | missed | Lists section | hub.function.projects-sessions-hub-lists-client |
| Non-visual | missed | hub.function.projects-sessions-hub-lists-client | hub.endpoint.api-hub-lists |
| Non-visual | missed | hub.endpoint.api-hub-lists | hub.module.projects-sessions-hub-lists-r2-store |
| Non-visual | missed | hub.endpoint.api-hub-lists | hub.module.projects-sessions-hub-lists-mock-store |
| Non-visual | missed | hub.endpoint.api-hub-lists | hub.module.projects-sessions-hub-lists-store-types |
| Non-visual | missed | hub.endpoint.api-hub-lists | hub.module.projects-sessions-hub-lists-store-error |
| Non-visual | missed | reports.module.projects-sessions-hub-home-hub-lists-reducer | reports.module.projects-sessions-hub-home-hub-list-permission-error |
| Non-visual | extra | HubListDetailPage | reports.function.projects-sessions-hub-home-hub-list-detail-helpers |
| Non-visual | extra | HubListDetailSidebar | reports.function.projects-sessions-hub-home-hub-list-detail-helpers |
| Non-visual | extra | HubListDetailPage | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListDetailSidebar | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListItemRow | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListDueDialog | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListsPage | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubHomeListsCard | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.function.projects-sessions-hub-lists-client | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListCard | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-bridge | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists-item-reducer | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListsSection | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubNewListDialog | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-client | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists-actions | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-client-types | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.function.projects-sessions-hub-lists-client-types | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-mock-store | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-r2-store | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.module.projects-sessions-hub-lists-store-types | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | listsApiSchema | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists-reducer | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | hub.module.projects-sessions-lists-mock-fixtures | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListItemRow | reports.function.projects-sessions-hub-home-hub-list-item-row |
| Non-visual | extra | hubListDetailHelpers | reports.module.projects-sessions-hub-home-hub-calendar-model |
| Non-visual | extra | hubLists | reports.module.projects-sessions-hub-home-hub-calendar-model |
| Non-visual | extra | hubCalendarModel | reports.module.projects-sessions-hub-home-hub-calendar-model-types |
| Non-visual | extra | hubLists | reports.module.projects-sessions-hub-home-hub-calendar-model-types |
| Non-visual | extra | hubLists | reports.module.projects-sessions-hub-home-hub-scope-types |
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
| Non-visual | extra | hub.module.projects-sessions-hub-lists-store-error | reports.module.projects-sessions-hub-home-hub-list-permission-error |
| Non-visual | extra | desktop.function.projects-sessions-native-lists-client | reports.module.projects-sessions-hub-home-hub-lists-actions |

| Input | SHA-256 |
| --- | --- |
| Reference plan | 5c6e5cc80fc88b7f9baeddbc3a0b4d3f76533e3196aa916091554aa6b0cb3622 |
| Reference crop manifest | dafef064ab6553d5f151c86df8a512697574d74af09af5ef397b65a83bdb9749 |
| Generator run | b0064b3647ed3b879ed8318983ca970591fd77c5eeae7e1b9af948ec526fb413 |

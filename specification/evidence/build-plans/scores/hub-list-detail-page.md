# HubListDetailPage plan comparison

| Input | Build revision | Source revision | Artboard | Artboard blob |
| --- | --- | --- | --- | --- |
| Handwritten reference | 0e876f9f5509ea84dda6e123c82c801bebf4474b | fdd1a10f7a9a24fbb43ba8b2e2e7aac09e134a03 | designs/lists/ListDesktop.html | bd3207a05cf340e38f492c41c2ba92e57d92cf08 |
| Generated plan | b11b3c18a56bb2d91e30e153ccbf8f4a3ba23f50 | fdd1a10f7a9a24fbb43ba8b2e2e7aac09e134a03 | designs/lists/ListDesktop.html | bd3207a05cf340e38f492c41c2ba92e57d92cf08 |

| Inventory | Found | Missed | Extra |
| --- | --- | --- | --- |
| Visual parts | 6 | 10 | 16 |
| Visual uses | 1 | 20 | 26 |
| Non-visual modules | 17 | 0 | 1 |
| Non-visual uses | 23 | 7 | 34 |

| Matched visual parts | Result |
| --- | --- |
| Shared or page-specific agrees | 6/6 |
| Build status agrees | 4/6 |
| Comparable crops / reference parts | 6/16 |
| Mean intersection over union of comparable crops | 0.665 |

## Data, main and shared components

| Step scope in the rendered plan | Found | Missed | Extra | Reuse agreement |
| --- | --- | --- | --- | --- |
| 1. Data | 17 | 0 | 1 | 17/17 |
| 2. Main | 2 | 3 | 7 | 2/2 |
| 3. Shared | 4 | 7 | 9 | 2/4 |

Reuse agreement compares unchanged or planned reuse against work (build or adapt) among identities found in the same scope. A misplaced identity is missed in its reference scope and extra in its generated scope. These counts describe the assembled plan, including data added by registry traversal.

Visual parts match by unit ID first. Distinct proposed IDs can match by a unique, equal name (ignoring case and whitespace). Non-visual modules match by unit ID. Each uses edge runs from caller to dependency.

## Visual parts

| Result | Reference part | Generated part | Ownership (ref → gen) | Status (ref → gen) | Crop IoU |
| --- | --- | --- | --- | --- | --- |
| found | HubListDetailPage (reports.component.projects-sessions-hub-home-hub-list-detail-page) | List detail page (reports.component.projects-sessions-hub-home-hub-list-detail-page) | page-specific | adapt | 1.000 |
| found | Card frame (reports.component.explorer-ui-explorer-kit-card) | Section heading (reports.component.explorer-ui-explorer-kit-card) | shared | reuse | 0.000 |
| found | HubListDetailSidebar (reports.component.projects-sessions-hub-home-hub-list-detail-sidebar) | List detail sidebar (reports.component.projects-sessions-hub-home-hub-list-detail-sidebar) | page-specific | adapt | 0.999 |
| found | List item row (reports.component.projects-sessions-hub-home-hub-list-item-row) | List item row (reports.component.projects-sessions-hub-home-hub-list-item-row) | shared | adapt → reuse | 1.000 |
| missed | Agents that can add (reports.component.projects-sessions-hub-home-list-detail-page-agent-access-section) | — | page-specific → — | build → — | unmatched part |
| missed | Progress section (reports.component.projects-sessions-hub-home-list-detail-page-progress-section) | — | page-specific → — | build → — | unmatched part |
| missed | Tracking section (reports.component.projects-sessions-hub-home-list-detail-page-tracking-section) | — | page-specific → — | build → — | unmatched part |
| missed | Add agent button (reports.component.shared-primitives-add-agent-button) | — | shared → — | build → — | unmatched part |
| missed | Add item input (reports.component.shared-primitives-add-item-input) | — | shared → — | build → — | unmatched part |
| found by name | Agent chip (reports.component.shared-primitives-agent-chip) | Agent chip (component.agent-chip) | shared | build | 0.987 |
| found | Label and value pair (reports.component.shared-primitives-detail-list) | Setting row (reports.component.shared-primitives-detail-list) | shared | reuse → adapt | 0.002 |
| missed | Progress bar (reports.component.shared-primitives-progress-bar) | — | shared → — | build → — | unmatched part |
| missed | Section heading (reports.component.shared-primitives-section-heading) | — | shared → — | build → — | unmatched part |
| missed | Setting toggle (reports.component.shared-primitives-setting-toggle) | — | shared → — | build → — | unmatched part |
| missed | Settings list (reports.component.shared-primitives-settings-list) | — | shared → — | build → — | unmatched part |
| missed | Settings row (reports.component.shared-primitives-settings-row) | — | shared → — | build → — | unmatched part |
| extra | — | Add item row (component.add-item-row) | — → page-specific | — → build | unmatched part |
| extra | — | Agents card (component.agents-card) | — → page-specific | — → build | unmatched part |
| extra | — | Done subheader (component.done-subheader) | — → page-specific | — → build | unmatched part |
| extra | — | Icon delete button (component.icon-delete-button) | — → shared | — → build | unmatched part |
| extra | — | Item check box (component.item-check-box) | — → shared | — → build | unmatched part |
| extra | — | Items card (component.items-card) | — → page-specific | — → build | unmatched part |
| extra | — | List summary actions (component.list-summary-actions) | — → page-specific | — → build | unmatched part |
| extra | — | Progress card (component.progress-card) | — → page-specific | — → build | unmatched part |
| extra | — | Progress meter (component.progress-meter) | — → shared | — → build | unmatched part |
| extra | — | Text link (component.text-link) | — → shared | — → build | unmatched part |
| extra | — | Toggle switch (component.toggle-switch) | — → shared | — → build | unmatched part |
| extra | — | Tracking card (component.tracking-card) | — → page-specific | — → build | unmatched part |
| extra | — | Show more link (reports.component.activity-list) | — → shared | — → adapt | unmatched part |
| extra | — | Status chip (reports.component.explorer-ui-explorer-kit-pill) | — → shared | — → reuse | unmatched part |
| extra | — | Action button (reports.component.shared-primitives-atoms-html-button) | — → shared | — → reuse | unmatched part |
| extra | — | Text input (reports.component.shared-primitives-atoms-html-input) | — → shared | — → reuse | unmatched part |

Crop IoU measures the intersection area divided by the union area in artboard CSS pixels. Identical rectangles score 1 and disjoint rectangles score 0. The mean includes comparable pairs only.

## Nearby crops for missed identities

For each missed identity with overlapping pixels, the table shows the closest generated rectangle, including ties. Multiple parts can occupy the same rectangle. These suggestions receive no identity or uses credit.

| Reference part | Closest generated part | Ownership (ref → gen) | Status (ref → gen) | Crop IoU |
| --- | --- | --- | --- | --- |
| Agents that can add | Agents card (component.agents-card) | page-specific | build | 0.995 |
| Progress section | Progress card (component.progress-card) | page-specific | build | 0.999 |
| Tracking section | Tracking card (component.tracking-card) | page-specific | build | 0.998 |
| Add agent button | Agents card (component.agents-card) | shared → page-specific | build | 0.068 |
| Add item input | Add item row (component.add-item-row) | shared → page-specific | build | 1.000 |
| Progress bar | Progress meter (component.progress-meter) | shared | build | 1.000 |
| Section heading | Section heading (reports.component.explorer-ui-explorer-kit-card) | shared | build → reuse | 1.000 |
| Setting toggle | Toggle switch (component.toggle-switch) | shared | build | 0.977 |
| Settings list | Tracking card (component.tracking-card) | shared → page-specific | build | 0.998 |
| Settings row | Setting row (reports.component.shared-primitives-detail-list) | shared | build → adapt | 0.993 |

## Non-visual modules

| Result | Reference module | Generated module | Status (ref → gen) |
| --- | --- | --- | --- |
| found | List detail helpers (reports.function.projects-sessions-hub-home-hub-list-detail-helpers) | List detail helpers (reports.function.projects-sessions-hub-home-hub-list-detail-helpers) | reuse |
| found | Lists data (reports.module.projects-sessions-hub-home-hub-lists) | Lists model (reports.module.projects-sessions-hub-home-hub-lists) | reuse |
| found | List item row logic (reports.function.projects-sessions-hub-home-hub-list-item-row) | Item row helpers (reports.function.projects-sessions-hub-home-hub-list-item-row) | reuse |
| found | Calendar helpers (reports.module.projects-sessions-hub-home-hub-calendar-model) | Calendar model (reports.module.projects-sessions-hub-home-hub-calendar-model) | reuse |
| found | Calendar types (reports.module.projects-sessions-hub-home-hub-calendar-model-types) | Calendar model types (reports.module.projects-sessions-hub-home-hub-calendar-model-types) | reuse |
| found | Scope types (reports.module.projects-sessions-hub-home-hub-scope-types) | Scope types (reports.module.projects-sessions-hub-home-hub-scope-types) | reuse |
| found | Lists client (hub.function.projects-sessions-hub-lists-client) | Hub lists client (hub.function.projects-sessions-hub-lists-client) | reuse |
| found | Lists client types (hub.function.projects-sessions-hub-lists-client-types) | Lists client types (hub.function.projects-sessions-hub-lists-client-types) | reuse |
| found | List actions (reports.module.projects-sessions-hub-home-hub-lists-actions) | Lists actions (reports.module.projects-sessions-hub-home-hub-lists-actions) | reuse |
| found | Lists API (hub.endpoint.api-hub-lists) | Lists HTTP route (hub.endpoint.api-hub-lists) | reuse |
| found | Saved lists store (hub.module.projects-sessions-hub-lists-r2-store) | R2 lists store (hub.module.projects-sessions-hub-lists-r2-store) | reuse |
| found | Mock lists store (hub.module.projects-sessions-hub-lists-mock-store) | Mock lists store (hub.module.projects-sessions-hub-lists-mock-store) | reuse |
| found | Lists store types (hub.module.projects-sessions-hub-lists-store-types) | Lists store interface (hub.module.projects-sessions-hub-lists-store-types) | reuse |
| found | Lists storage errors (hub.module.projects-sessions-hub-lists-store-error) | Lists store error translation (hub.module.projects-sessions-hub-lists-store-error) | reuse |
| found | List changes (reports.module.projects-sessions-hub-home-hub-lists-reducer) | Lists reducer (reports.module.projects-sessions-hub-home-hub-lists-reducer) | reuse |
| found | List item changes (reports.module.projects-sessions-hub-home-hub-lists-item-reducer) | Item reducer (reports.module.projects-sessions-hub-home-hub-lists-item-reducer) | reuse |
| found | List permission errors (reports.module.projects-sessions-hub-home-hub-list-permission-error) | List permission error (reports.module.projects-sessions-hub-home-hub-list-permission-error) | reuse |
| extra | — | Lists mock fixtures (hub.module.projects-sessions-lists-mock-fixtures) | — → reuse |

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
| Visual | extra | component.items-card | component.add-item-row |
| Visual | extra | component.agents-card | reports.component.shared-primitives-agent-chip |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | component.agents-card |
| Visual | extra | component.items-card | component.done-subheader |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-item-row | component.icon-delete-button |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-item-row | component.item-check-box |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-page | component.items-card |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-page | component.list-summary-actions |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | component.progress-card |
| Visual | extra | component.progress-card | component.progress-meter |
| Visual | extra | component.done-subheader | component.text-link |
| Visual | extra | reports.component.activity-list | component.text-link |
| Visual | extra | component.tracking-card | component.text-link |
| Visual | extra | component.tracking-card | component.toggle-switch |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-detail-sidebar | component.tracking-card |
| Visual | extra | component.items-card | reports.component.activity-list |
| Visual | extra | component.items-card | reports.component.explorer-ui-explorer-kit-card |
| Visual | extra | component.progress-card | reports.component.explorer-ui-explorer-kit-card |
| Visual | extra | component.tracking-card | reports.component.explorer-ui-explorer-kit-card |
| Visual | extra | component.agents-card | reports.component.explorer-ui-explorer-kit-card |
| Visual | extra | reports.component.projects-sessions-hub-home-hub-list-item-row | reports.component.explorer-ui-explorer-kit-pill |
| Visual | extra | component.items-card | reports.component.projects-sessions-hub-home-hub-list-item-row |
| Visual | extra | component.list-summary-actions | reports.component.shared-primitives-atoms-html-button |
| Visual | extra | component.add-item-row | reports.component.shared-primitives-atoms-html-button |
| Visual | extra | component.add-item-row | reports.component.shared-primitives-atoms-html-input |
| Visual | extra | component.tracking-card | reports.component.shared-primitives-detail-list |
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
| Non-visual | extra | hub.function.projects-sessions-hub-lists-client | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists-item-reducer | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | HubListsSection | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists | reports.module.projects-sessions-hub-home-hub-lists |
| Non-visual | extra | reports.module.projects-sessions-hub-home-hub-lists-actions | reports.module.projects-sessions-hub-home-hub-lists |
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

| Input | SHA-256 |
| --- | --- |
| Reference plan | 5c6e5cc80fc88b7f9baeddbc3a0b4d3f76533e3196aa916091554aa6b0cb3622 |
| Reference crop manifest | dafef064ab6553d5f151c86df8a512697574d74af09af5ef397b65a83bdb9749 |
| Generator run | 916008bea973557c6bd4ce6313b7ddcf1268f4905ce5f244b0063ed400dd4e52 |

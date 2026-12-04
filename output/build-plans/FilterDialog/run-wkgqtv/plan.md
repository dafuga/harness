Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | FilterDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | FilterDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | FilterDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Filter Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Changed-only switch row | A single 512x48 row with the visible label "Changed only" and an on/off switch (40x24) that sets the changed-only filter. Inventory e98 to e101. | FilterDialog | [View](./main-0.png) |
| Filter select rows | Three stacked 512x64 rows, one each for Verification, Planning, and Order, grouped as one repeated section. Each row has a visible label (16px high) above a 512x40 selector that shows its current value ("All verification", "All planning", "Name") with a 16x16 icon. Inventory e102 to e104, e108 to e110, and e114 to e116. | FilterDialog | [View](./main-1.png) |
| Filter actions footer | A 560x72 footer with two buttons: "Reset filters" (120x40), which restores the filter defaults, and "Done" (72x40), which applies the draft filters. Inventory e120 to e122. | FilterDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Filter settings list | Settings list of label and control rows in the FilterDialog body, holding three filter rows: Verification, Planning, and Order. | Filter select rows | new | — | [View](./shared-0.png) |
| Filter setting row | Repeated row in the filter settings list. Each instance pairs a filter label (Verification, Planning, Order) with a select control showing its current value. | Filter select rows | new | — | [View](./shared-1.png) |
| Filter select control | Dropdown-style field inside each filter setting row. It shows the current selection (All verification, All planning, Name) and has a small arrow icon. It is a select trigger, not a text input. | Filter setting row | new | — | [View](./shared-2.png) |
| Filter label value pair | Label and value pair inside each filter setting row. The label text (Verification, Planning, Order) names the filter, and the value text (All verification, All planning, Name) shows its current selection. | Filter setting row | new | — | [View](./shared-3.png) |
| Changed-only toggle | On/off switch with role switch, labeled Changed only. It shows a track and a knob, and it sits in the changed-only row of the dialog. | Changed-only switch row | new | — | [View](./shared-4.png) |
| Close icon button | Icon-only button with accessible label Close. It shows a close (X) glyph and sits in the dialog's top bar. | FilterDialog | new | — | [View](./shared-5.png) |
| Reset filters button | Text button labeled Reset filters in the actions footer. | Filter actions footer | new | — | [View](./shared-6.png) |
| Done button | Text button labeled Done in the actions footer. | Filter actions footer | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Filter state store | Holds the applied and draft values for the changed-only switch, verification filter, planning filter and order, with their default values and per-field setters. | FilterDialog changed-only switch, FilterDialog verification select, FilterDialog planning select, FilterDialog order select, Filter dialog controller | NEW | new |
| Filter and sort helper | Pure function that applies the changed-only, verification and planning filters and then orders the list by name. | Filter dialog controller (Done), Filtered list shown on the page | NEW | new |
| Reset filters action | Restores every filter field and the order to its default value in the filter state store. | FilterDialog Reset filters button | NEW | new |
| Filter dialog controller | Controls opening and closing the dialog, commits the draft filters on Done, discards draft changes on Close, and hands the applied result to the page. | FilterDialog Done button, FilterDialog Close button, Filter state store, Filter and sort helper | NEW | new |

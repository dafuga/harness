Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | CatalogPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | CatalogPage | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Catalog Page | The complete approved page. | — | [View](./artboard-0.png) |
| Changed only toggle | Row (e79) with the 'Changed only' label and a switch (e81) that limits the catalog list to changed entries. Reusable toggle control. | CatalogPage | [View](./main-0.png) |
| Filter select group | Three repeated filter groups (e82 Verification, e92 Planning, e102 Order) sharing one structure: a group label, a trigger showing the current selection with a chevron icon, and a listbox of options. Verification options are All verification, Verified and Not verified. Planning options are All planning, Planned and Implemented. Order options are Name and Design version. Reusable select control. | CatalogPage | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Filter select trigger | Dropdown field that shows the currently chosen filter value as text (for example All verification, All planning, Name) with a 16px icon at its right edge. It sits at the top of each filter group, about 408x40, and opens its option list. | Filter select group | new | — | [View](./shared-0.png) |
| Filter option list | Listbox of selectable filter options shown beneath a filter select trigger, about 408x32 in the primary design. Each group shows one list: Verification, Planning, and Order. | Filter select group | new | — | [View](./shared-1.png) |
| Filter option row | A single selectable option inside a filter option list, about 136x32 for the verification and planning groups and 200x32 for the order group. It shows a text label such as All verification, Verified, Not verified, Planned, Implemented, Name, or Design version. | Filter option list | new | — | [View](./shared-2.png) |
| Filter group heading | Short text label that titles each filter group, about 408x16: Verification, Planning, and Order. It sits above the group's select trigger. | Filter select group | new | — | [View](./shared-3.png) |
| Switch toggle | On/off switch control, about 40x24, with the accessible role switch. It sits in the Changed only row and is the only toggle on the page. | Changed only toggle | new | — | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Catalog snapshot source | Resolves the selected branch and commit and supplies the validated read-only catalog snapshot that the page loads. | Catalog page data load | packages/hub/src/routes/api/[...path]/hub-projection-service/hubSnapshot.ts | exists |
| Catalog entries source | Provides the catalog entries the page lists, carrying the verification, planning, changed and design-version values that the filters and sort order need. | Catalog list, Catalog filter and sort helper | packages/hub/src/routes/api/[...path]/hub-projection-service/hubCatalog.ts | changes |
| Verification status source | Supplies the latest approval that binds a design version so each entry can be classed as verified or not verified for the verification filter. | Verification filter options, Catalog filter and sort helper | packages/hub/src/utils/networking-security/hub-catalog/hubApproval.ts | exists |
| Planning status source | Turns committed plans into catalog planning records so each entry can be classed as planned or implemented for the planning filter. | Planning filter options, Catalog filter and sort helper | packages/hub/src/utils/networking-security/hub-catalog/hubPlanRecord.ts | exists |
| Catalog filter and sort helper | Pure helper that applies the changed-only, verification and planning filters and the name or design-version ordering to catalog entries. | Catalog list, Filter dialog | NEW | new |
| Filter dialog state controller | Owns the filters dialog open and close state and the selected changed-only, verification, planning and order values, applying them to the catalog list. | Filters dialog, Catalog page | NEW | new |

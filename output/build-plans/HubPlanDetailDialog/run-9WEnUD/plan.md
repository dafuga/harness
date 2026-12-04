Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubPlanDetailDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubPlanDetailDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubPlanDetailDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Plan Detail Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Stage and planning details | Single line of text under the dialog content area showing the plan's stage and planning details. Sits in its own block above the steps list. | HubPlanDetailDialog | [View](./main-0.png) |
| Steps | Section headed 'Steps · [done] of [total] complete' that lists the plan's steps in order. Each row shows a status icon and the step title. The four step rows are repeated instances of the same row, grouped here as one list. | HubPlanDetailDialog | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Close icon button | Icon-only button with the accessible label Close, sized 32x32, containing a 16x16 svg glyph and no visible text. | HubPlanDetailDialog | new | — | [View](./shared-0.png) |
| Steps heading | Section heading (h2) reading 'Steps · [done] of [total] complete', sized 632x16, titling the steps section. | Steps | new | — | [View](./shared-1.png) |
| Step list | Container of four step entries inside the steps section, sized 632x200. | Steps | new | — | [View](./shared-2.png) |
| Step row | Repeated entry in the step list, each sized 632x48, showing a 16x16 svg icon followed by a [step title] span. | Step list | new | — | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Plan detail store | Holds the open plan's loaded detail, loading and error state, and the last complete snapshot while a refresh runs. | HubPlanDetailDialog, Steps section | NEW | new |
| Plan detail API client | Reads one plan's detail for the signed-in account and returns only the data that account is granted. | Plan detail store | packages/hub/src/utils/browser-bridge/browserBridge.ts | changes |
| Plan detail projection | Combines the plan's catalog entity with its contract, stage summary and step records for the detail read. | Plan detail API client | packages/hub/src/routes/api/[...path]/hub-projection-service/hubEntity.ts | changes |
| Plan step records source | Validates the committed plan and turns its current steps into planning records with their done or pending state. | Plan detail projection | packages/hub/src/utils/networking-security/hub-catalog/hubPlanRecord.ts | exists |
| Plan summary helper | Derives the completed and total step counts, the project and state label line, and the stage detail line from plan data. | HubPlanDetailDialog, Steps section | NEW | new |
| Plan detail dialog controller | Opens the dialog for a chosen plan, closes it on request, and clears the store so the next open starts clean. | HubPlanDetailDialog | NEW | new |

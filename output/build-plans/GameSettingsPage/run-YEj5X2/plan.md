Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | GameSettingsPage | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | GameSettingsPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Game Settings Page | The complete approved page. | — | [View](./artboard-0.png) |
| View title field | Labeled row showing the view title 'View title' with its current value 'The courtyard' in the primary design (512x64). Shows the title as a single-line text field in the phone alternate. | GameSettingsPage | [View](./main-0.png) |
| Dimension selector | Labeled row for the dimension choice, with the 'Dimension' label and the current value '2D' followed by a chevron icon (512x64). Acts as a combobox-style selector in the phone alternate. Reusable control for choosing the dimension. | GameSettingsPage | [View](./main-1.png) |
| Art direction field | Labeled multi-line text area with the 'Art direction' label and the description text 'Lush illustrated garden, warm stone, soft sunlight. Preserve the player, key and door positions.' (512x136). Shown as a text box in the phone alternate. | GameSettingsPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| View settings heading | Heading text 'View settings' (h2) at the top of the view, identifying the settings view. Shows only the title text. | GameSettingsPage | new | — | [View](./shared-0.png) |
| Close icon button | Icon-only action button labeled 'Close' that shows a 16x16 icon in a 32x32 target. It has no visible text. | GameSettingsPage | new | — | [View](./shared-1.png) |
| Settings list | Group of label and control rows that holds the View title, Dimension and Art direction fields. | GameSettingsPage | new | — | [View](./shared-2.png) |
| Settings row | Repeated row that pairs one field label with its control. The settings list repeats it for View title, Dimension and Art direction. | Settings list | new | — | [View](./shared-3.png) |
| Label and value pair | Field label text (View title, Dimension, Art direction) paired with the value or control it names. | Settings row | new | — | [View](./shared-4.png) |
| Text input | Editable text box showing its current value. In View title it shows the single line 'The courtyard'. In Art direction it shows a longer multi-line description. | View title field, Art direction field | new | — | [View](./shared-5.png) |
| Select dropdown | Combobox-style control showing the current choice '2D' with a 16x16 icon alongside the value. | Dimension selector | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| View settings store | Holds the editable view settings draft (title, dimension, art direction) and tracks whether it has unsaved changes. | Game settings page content, View settings update action | NEW | new |
| View settings API client | Loads the current view settings for the project and saves changes to them. | View settings store, Game settings page content | NEW | new |
| Dimension options helper | Supplies the dimension choices for the combobox and formats the selected value for display. | Dimension selector control | NEW | new |
| Settings dialog controller | Controls opening and closing the View settings dialog and handles the Close action. | Game settings page content | NEW | new |
| Page API context access | Retrieves the page-scoped API service through Svelte context for the settings API client. | View settings API client | packages/hub/src/utils/browserContext.ts | exists |

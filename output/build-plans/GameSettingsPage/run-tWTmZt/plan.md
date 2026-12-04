Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | GameSettingsPage | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | GameSettingsPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Game Settings Page | The complete approved page. | — | [View](./artboard-0.png) |
| View settings form | The main content body of the game settings dialog, stacked vertically. It contains three settings rows: the View title row showing "The courtyard", the Dimension row showing "2D", and the Art direction block with the description text "Lush illustrated garden, warm stone, soft sunlight. Preserve the player, key and door positions." | GameSettingsPage | [View](./main-0.png) |
| Dimension select | Reusable dropdown-style control that displays the current dimension value ("2D") with a trailing chevron icon. | GameSettingsPage | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Settings list | Container holding the stacked settings rows (View title, Dimension, Art direction) in the approved design's body area. | View settings form | new | — | [View](./shared-0.png) |
| Settings row | One repeated row inside the settings list, holding a label and its value or control. Three instances are visible: View title showing The courtyard, Dimension showing 2D with a chevron, and Art direction showing a multi-line description. | Settings list | new | — | [View](./shared-1.png) |
| Label and value pair | A small caption label paired with its value text. Visible as View title with The courtyard, Dimension with 2D, and Art direction with the garden description paragraph. | Settings row | new | — | [View](./shared-2.png) |
| Select field | Dropdown control showing the current choice 2D with a chevron icon at its right edge, shown in the Dimension row. | Dimension select | new | — | [View](./shared-3.png) |
| Close icon action | Icon-only action in the top bar with the accessible label Close and a 16x16 icon, placed beside the View settings title. | GameSettingsPage | new | — | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Game view settings store | Holds the loaded view settings (title, dimension, art direction), the in-progress draft edits, and whether the draft differs from the saved values. | Game settings dialog content, Save view settings action, Settings dialog open/close controller | NEW | new |
| Game view settings API client | Reads the saved view settings for the game and writes an updated set of view settings. | Game view settings store, Save view settings action | NEW | new |
| Settings draft validation helper | Pure helper that checks title, dimension choice and art direction text against their limits and reports only the fields that changed. | Game view settings store, Save view settings action | NEW | new |
| Save view settings action | Submits the validated draft through the API client, updates the stored snapshot on success, and surfaces save errors without losing edits. | Game settings dialog footer, Game view settings store | NEW | new |
| Settings dialog open/close controller | Controls whether the View settings dialog or phone sheet is open, discards unsaved draft edits on close, and resets the draft from the stored snapshot on reopen. | Game settings dialog close control, Game view settings store | packages/hub/src/utils/browserContext.ts | changes |
| Page-scoped API service access | Supplies the page-scoped API service through Svelte context so the settings reads and saves use the signed-in session. | Game view settings API client | packages/hub/src/utils/browserContext.ts | exists |

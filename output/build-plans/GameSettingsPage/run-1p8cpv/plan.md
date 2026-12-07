Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | GameSettingsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | GameSettingsPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Game Settings Page | The complete approved page. | — | [View](./artboard-0.png) |
| Game settings header | Page-specific top bar (header e62, about 1208x72) with the page title h1 'Game settings' (e63) and the unsaved-change status (span e64 with text '1 unsaved change' and icon e65). | GameSettingsPage | [View](./main-0.png) |
| Save and discard bar | Action bar (div e67, about 1208x56) placed directly below the header, with the 'Save changes' button (e68) and the 'Discard changes' button (e69) for the page's unsaved changes. | GameSettingsPage | [View](./main-1.png) |
| Settings category section | Category section (section e72, about 520x568) for the 'Atlas' settings category. Its heading row (e73) holds the h2 'Atlas' (e74) and the '8 settings' count (e75). Below it, the settings list (ul e76) contains two repeated setting rows, grouped within this one section: li e77 for 'Difficulty' with value text 'Standard' (e81) and 'Recommended' (e82), and li e83 for 'Turn timer' with value '30 seconds' (e87). | GameSettingsPage | [View](./main-2.png) |
| Turn timer section | New section in the right column of the two-column layout (about 600 by 568). It contains a Turn timer heading, a paragraph explaining that the time per move sets how long each player has to make a move and that the turn passes to the other player when the clock runs out, a Time per move row whose combobox shows 30 seconds, a note that the setting applies to new games while games in progress keep their current timer, and a last-changed note reading Last changed: not recorded. | GameSettingsPage | [View](./main-3.png) |
| Sync status | New page-specific status line below the two-column layout, at the bottom of the page body (about 1144 px wide). It is plain text that reads Synced to Studio Mac 12 min ago and sits outside the save and discard bar, which holds only buttons. | GameSettingsPage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Status badge | Small status label with a short message, used for the unsaved change notice in the header and for the Recommended tag beside a setting's value. | Game settings header, Settings row | reuse | StatusBadge | [View](./shared-1.png) |
| Text button | Text-labelled action button used for Save changes and Discard changes in the save bar. (Size variant: 160x44) (Style variant: Discard changes [bg:rgb(255, 255, 255);fg:rgb(13, 26, 38);border:rgb(178, 184, 191)]) | Save and discard bar | reuse | TextButton | [View](./shared-2.png) |
| Section heading | Category title with a settings count shown beside it. | Settings category section, Turn timer section | reuse | SectionHeading | [View](./shared-3.png) |
| Settings row | Full-width tappable row showing a setting's name and current value, with an optional tag; repeated for each setting in a category. | Settings category section | reuse | DetailRow | [View](./shared-5.png) |
| Label value pair | Setting name shown as a label with its current value, inside each settings row. | Settings row | reuse | LabelValuePair | [View](./shared-6.png) |
| Labeled form row | Field with the label 'Time per move' above its select control. | Turn timer section | reuse | LabeledFormRow | [View](./shared-8.png) |
| Select field button | Combobox button showing the current value '30 seconds' with a small trailing icon. | Labeled form row | reuse | SelectFieldButton | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Game settings store | Holds the saved game settings and the editable draft copy, loads them for the page, reports how many draft values differ from saved values, runs the save and discard actions, and tracks which setting is open on compact layouts. | GameSettingsPage top bar, GameSettingsPage settings list | NEW | new |
| Game settings API client | Requests the saved game settings for the page and sends the draft values when changes are saved. | Game settings store | NEW | new |
| Game settings catalog | Defines the game setting groups and each setting's key, allowed values, unit, default value, and help text. | Game settings store, GameSettingsPage settings list | NEW | new |
| Settings change tracker | Compares draft settings with saved settings and reports which setting keys changed and the total count of unsaved changes. | Game settings store | NEW | new |
| Settings sync status source | Provides the name of the device the settings are synced to, the time of the last sync, and the time the settings were last changed, with an empty value when no change has been recorded. | GameSettingsPage sync status | NEW | new |
| Settings display formatter | Formats setting values for display, including option names, durations with units, unsaved change counts, relative times such as minutes ago, and a fallback for missing timestamps. | GameSettingsPage top bar, GameSettingsPage settings list, GameSettingsPage sync status | NEW | new |
| Setting activation handler | Handles activation of any settings entry in the list. Resolves the next valid value for that setting from the game settings catalog (on/off flip or next option for multi-option settings) and passes the change to the game settings store. Holds no state of its own. | GameSettingsPage | NEW | new |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/game-settings-page-redraw/Desktop.html | 1440x900 | [View](./artboard-0.png) |
| desktop | dark | designs/game-settings-page-redraw/Desktop.html | 1440x900 | [View](./artboard-0.dark.png) |
| tablet | light | designs/game-settings-page-redraw/Tablet.html | 834x1194 | [View](./artboard-1.png) |
| tablet | dark | designs/game-settings-page-redraw/Tablet.html | 834x1194 | [View](./artboard-1.dark.png) |
| phone | light | designs/game-settings-page-redraw/Phone.html | 390x844 | [View](./artboard-2.png) |
| phone | dark | designs/game-settings-page-redraw/Phone.html | 390x844 | [View](./artboard-2.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| GameSettingsPage | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | [View](./artboard-1.png) | [View](./artboard-1.dark.png) | [View](./artboard-2.png) | [View](./artboard-2.dark.png) |
| Game settings header | [View](./main-0.png) | [View](./main-0.dark.png) | [View](./main-0.tablet.png) | [View](./main-0.tablet.dark.png) | — | — |
| Save and discard bar | [View](./main-1.png) | [View](./main-1.dark.png) | [View](./main-1.tablet.png) | [View](./main-1.tablet.dark.png) | — | — |
| Settings category section | [View](./main-2.png) | [View](./main-2.dark.png) | [View](./main-2.tablet.png) | [View](./main-2.tablet.dark.png) | — | — |
| Turn timer section | [View](./main-3.png) | [View](./main-3.dark.png) | [View](./main-3.tablet.png) | [View](./main-3.tablet.dark.png) | [View](./main-3.phone.png) | [View](./main-3.phone.dark.png) |
| Sync status | [View](./main-4.png) | [View](./main-4.dark.png) | [View](./main-4.tablet.png) | [View](./main-4.tablet.dark.png) | — | — |
| Status badge | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| Text button | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| Section heading | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| Settings row | [View](./shared-5.png) | [View](./shared-5.dark.png) | — | — | — | — |
| Label value pair | [View](./shared-6.png) | [View](./shared-6.dark.png) | — | — | — | — |
| Labeled form row | [View](./shared-8.png) | [View](./shared-8.dark.png) | — | — | — | — |
| Select field button | [View](./shared-9.png) | [View](./shared-9.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Phone tab bar | — | — | — | — | [View](./layout-1.png) | [View](./layout-1.dark.png) |

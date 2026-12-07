Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | GameSettingsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | GameSettingsPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | GameSettingsPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Game Settings Page | The complete approved page. | — | [View](./artboard-0.png) |
| Game settings section | The settings section for one game, sized 520x568. Its header shows the heading Atlas and the count '8 settings'. Below it is a list of setting rows; the rows in this region are Difficulty (Standard, Recommended), Turn timer (30 seconds), and Board theme (Birch). Only 3 of the 8 settings appear here, so later regions continue this section and should reuse this exact name. Individual rows are shared components and are not described here. | GameSettingsPage | [View](./main-0.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| SectionHeading | Group heading row showing the 'Atlas' title and the '8 settings' count. | Game settings section | reuse | SectionHeading | [View](./shared-1.png) |
| MenuLinkRow | Repeated full-width settings row, about 64px tall, showing one game setting's name and its current value. Visible in this slice: Difficulty, Turn timer, Board theme. | Game settings section | reuse | MenuLinkRow | [View](./shared-2.png) |
| LabelValuePair | Setting name on the left and its current value on the right inside each settings row, for example Turn timer and 30 seconds. | MenuLinkRow, Game settings section | reuse | LabelValuePair | [View](./shared-3.png) |
| StatusBadge | Small 'Recommended' tag shown beside the Difficulty value 'Standard'. | MenuLinkRow | adapt | StatusBadge | [View](./shared-4.png) |
| TextButton | Text action buttons 'Save changes' and 'Discard changes' in the top action bar. The button inside MenuLinkList. (Size variant: 159x44) (Style variant: Discard changes [bg:rgb(255, 255, 255);fg:rgb(13, 26, 38);border:rgb(178, 184, 191)]) | Page header, GameSettingsPage, MenuLinkList, MenuLinkRow | reuse | TextButton | [View](./shared-5.png) |
| MenuLinkList | List container that stacks the game settings rows vertically, one row per setting. | Game settings section | reuse | MenuLinkList | [View](./shared-6.png) |
| LabeledFormRow | Form row with the 'Time per move' label stacked above its control, spanning the card's content width. | Game settings section | reuse | LabeledFormRow | [View](./shared-7.png) |
| SelectFieldButton | Select field button showing the current turn timer value '30 seconds' with a trailing chevron icon. | Game settings section | reuse | SelectFieldButton | [View](./shared-8.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Game settings catalog | Defines the settings in the group: each setting's identifier, its allowed values, its recommended value, and the total number of settings in the group. | Game settings store, Settings group section, Setting value formatter | NEW | new |
| Game settings API client | Loads the saved game settings and submits the draft values when a save is requested, returning the stored result or an error. | Game settings store, Save and discard actions | NEW | new |
| Game settings store | Holds the saved game settings and an editable draft copy, applies changes to individual setting values in the draft, and reports whether the draft differs from the saved values. | GameSettingsPage, Settings group section, Save and discard actions | NEW | new |
| Setting value formatter | Converts a stored setting value into the text shown for it, adding units where a setting needs them, and reports whether the value is the recommended choice. | Setting row | NEW | new |
| Setting selection controller | Tracks which setting is currently active and updates that selection when a setting row is activated. | Setting row, Settings group section | NEW | new |
| Save and discard actions | Saves the draft through the API client and, on success, makes the saved values match the draft; discards the draft by resetting it to the saved values; and reports whether a save is in progress. | Save and discard toolbar | NEW | new |
| Relative time formatter | Converts a stored timestamp into short relative wording such as minutes ago, and supplies the not-recorded fallback when no timestamp is stored. | Turn timer section (last changed line), Sync status line | NEW | new |
| Sync status source | Supplies the name of the device the game settings are synced to and the time of its most recent sync, separate from the game settings data. | Sync status line | NEW | new |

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
| Game settings section | [View](./main-0.png) | [View](./main-0.dark.png) | [View](./main-0.tablet.png) | [View](./main-0.tablet.dark.png) | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| SectionHeading | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| MenuLinkRow | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| LabelValuePair | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| StatusBadge | [View](./shared-4.png) | [View](./shared-4.dark.png) | — | — | — | — |
| TextButton | [View](./shared-5.png) | [View](./shared-5.dark.png) | — | — | — | — |
| MenuLinkList | [View](./shared-6.png) | [View](./shared-6.dark.png) | — | — | — | — |
| LabeledFormRow | [View](./shared-7.png) | [View](./shared-7.dark.png) | — | — | — | — |
| SelectFieldButton | [View](./shared-8.png) | [View](./shared-8.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Page header | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |
| Phone tab bar | — | — | — | — | [View](./layout-2.png) | [View](./layout-2.dark.png) |

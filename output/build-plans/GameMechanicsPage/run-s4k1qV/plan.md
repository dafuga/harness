Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | GameMechanicsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | GameMechanicsPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Game Mechanics Page | The complete approved page. | — | [View](./artboard-0.png) |
| Top bar | Page top bar with a back link labeled "← Back to project" and the "Game Views" heading. | GameMechanicsPage | [View](./main-0.png) |
| View bar | Bar showing the current view ("The courtyard") with a view picker, a "New view" button, and a view settings icon button. | GameMechanicsPage | [View](./main-1.png) |
| Game section navigation | Navigation row with three tabs for the game sections: Preview, Checkpoints, and Mechanics. | GameMechanicsPage | [View](./main-2.png) |
| Mechanics section | Mechanics page content with the "Mechanics" heading, a note that the rules apply in every view and do not change checkpoints, and the list of mechanic cards. | GameMechanicsPage | [View](./main-3.png) |
| Mechanic card | Repeated card for one mechanic. Shows an editable title with a movement tag and a Remove button, an editable description, and read-only Inputs and Events lists. | GameMechanicsPage | [View](./main-4.png) |
| Add mechanic button | Button labeled "Add mechanic" with a plus icon that adds a new mechanic to the Mechanics section. | GameMechanicsPage | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Label value pair | A label span paired with a value element. In the View bar, the 'View' label is paired with the view dropdown button showing 'The courtyard'. In the Mechanic entry card, the 'Inputs' and 'Events' labels are each paired with a value list. | View bar, Mechanic entry card | new | — | [View](./shared-0.png) |
| Dropdown button | A button that shows the currently selected view name, 'The courtyard', with a 16x16 icon, and works as the View bar's view picker. Full width of its label pair, 40 tall. | View bar | new | — | [View](./shared-1.png) |
| Icon text button | A button with a 16x16 icon and a text label. Instances read 'New view' and 'Add mechanic' (the add buttons) and 'Remove' (in the mechanic card). | Add mechanic button, View bar, Mechanic entry card | new | — | [View](./shared-2.png) |
| Icon only button | A 40x40 button that shows only a 16x16 icon with no visible text. Its accessible label is 'View settings'. | View bar | new | — | [View](./shared-3.png) |
| Tab button | A text button for one game section, shown as 'Preview', 'Checkpoints' and 'Mechanics' in the Game section navigation. Each is 32 tall. | Game section navigation | new | — | [View](./shared-4.png) |
| Section heading | An h2 heading that titles a page section. In the Mechanics section it reads 'Mechanics'. | Mechanics section | new | — | [View](./shared-5.png) |
| Mechanic entry card | A card built from the card frame that holds one mechanic. It shows a title text input with a movement tag, a description text input, an Inputs value row, an Events value row, and a Remove button. | Mechanics section | new | — | [View](./shared-6.png) |
| Card frame | The bordered or filled box around a block of content. In the Mechanics section it wraps a single mechanic's title, description, inputs and events. | Mechanic entry card | new | — | [View](./shared-7.png) |
| Text input | An editable text field (role textbox) that displays and accepts text. In the mechanic entry card it holds the title 'Movement and collision' and the description 'Move independently from the view. Collect the key before passing the door.' | Mechanic entry card | new | — | [View](./shared-8.png) |
| Tag chip | A small labeled tag (span) reading 'movement', shown in the title area of the mechanic entry card. | Mechanic entry card | new | — | [View](./shared-9.png) |
| Value list | A list (role list) that groups the values for a label, such as 'x, y, choice' under Inputs or 'key-collected, door-opened' under Events. | Mechanic entry card | new | — | [View](./shared-10.png) |
| Value list item | One repeated entry (role listitem) inside a value list, showing a value text such as 'x, y, choice' or 'key-collected, door-opened'. | Value list | new | — | [View](./shared-11.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Game mechanics API client | Reads the game's mechanics list and sends create, update and remove requests for the mechanics that apply across every view. | Game mechanics store, Mechanic edit actions | NEW | new |
| Game mechanics store | Holds the game's mechanics list with loading and last complete state, and applies changes returned by the API client. | Mechanics section, Mechanic list helper | NEW | new |
| Game views selection store | Lists the game's views, tracks the selected view from the view bar, and keeps the active game section (Preview, Checkpoints, Mechanics). | View bar, Game section navigation | NEW | new |
| Mechanic list helper | Pure helpers that order mechanics, split and join comma-separated inputs and events, and validate title and description before saving. | Mechanic edit actions, Mechanics section | NEW | new |
| Mechanic edit actions | Add, edit and remove mechanic actions that validate input with the list helper and call the store to persist changes. | Add mechanic button, Mechanics section | NEW | new |
| Game views page loader | Reads the game and project from the route, loads views and mechanics on entry, and provides the back-to-project target. | Game views page | NEW | new |
| Page API context | Retrieves the page-scoped API service through Svelte context so the mechanics API client shares the signed-in session. | Game mechanics API client, Game views page loader | packages/hub/src/routes/browserContext.ts | exists |

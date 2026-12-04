Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | GameCheckpointsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Game Checkpoints Page | The complete approved page. | — | [View](./artboard-0.png) |
| Top bar | Page-level top row under the main area: a '← Back to project' link (104x16), the 'Game Views' heading (h1, 128x32), and a '+ Add checkpoint' button (144x32) that sits at the right of the row. | GameCheckpointsPage | [View](./main-0.png) |
| Checkpoint progress summary | Line above the canvas reading 'of 7 checkpoints complete', with the completed count '0' in bold and the hint text 'Select a checkpoint to edit it' beside it (1120x24). | GameCheckpointsPage | [View](./main-1.png) |
| Canvas zoom controls | Vertical group of three icon-only buttons (each 32x32 with a 16x16 icon) labeled Zoom in, Zoom out, and Fit view, stacked at the top-left of the checkpoint canvas (32x112). | GameCheckpointsPage | [View](./main-2.png) |
| Checkpoint grid cards | Grid of seven repeated checkpoint cards (each 128x120), separated by small 24x8 spacers. Each card has a 112x56 canvas thumbnail icon, a title, and a 'saved' timestamp. Titles in order: Title screen (saved 09:12), Tutorial: jump (saved 09:48), Level 1 start (saved 10:20), Collect the key (saved 11:05), Mid-level save (saved 12:31), Boss intro (saved 13:57), Level 1 complete (saved 14:20). | GameCheckpointsPage | [View](./main-3.png) |
| Execution trace panel | Collapsed disclosure panel at the bottom of the page (1120x32) with a summary row reading 'Execution trace (0)' and a chevron icon (16x16). | GameCheckpointsPage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading text "Game Views" at the top of the page, in the top bar row, about 128x32. | Top bar | new | — | [View](./shared-0.png) |
| Add button | Text button labeled "+ Add checkpoint" in the top bar, about 144x32. | Top bar | new | — | [View](./shared-1.png) |
| Icon-only button | Button with no visible text that shows a single icon. Used three times for zoom in, zoom out and fit view, each about 32x32. | Canvas zoom controls | new | — | [View](./shared-2.png) |
| Collapsible panel header | Summary row of a collapsible panel showing the label "Execution trace (0)" and a small icon, about 1120x16. | Execution trace panel | new | — | [View](./shared-3.png) |
| Card frame | Box that wraps a group of content and forms the outer shell of a checkpoint card. | Checkpoint card | new | — | [View](./shared-4.png) |
| Checkpoint card | Card-style button, about 128x120, holding a preview image (about 112x56) and two text lines: a checkpoint title and a "saved HH:MM" line. Seven instances are shown: Title screen, Tutorial: jump, Level 1 start, Collect the key, Mid-level save, Boss intro, Level 1 complete. | Checkpoint list row | new | — | [View](./shared-5.png) |
| Checkpoint list | List container that holds the checkpoint entries in the grid. Contains seven entries. | Checkpoint grid cards | new | — | [View](./shared-6.png) |
| Checkpoint list row | Repeated entry of the checkpoint list, one per checkpoint, each holding one checkpoint card. | Checkpoint list | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Game checkpoints store / API | Loads the game project's checkpoint list with each checkpoint's saved time and canvas image, and keeps it in one reactive store that the page reads and refreshes. | Game Views checkpoint grid, Checkpoint progress summary, Add checkpoint action | NEW | new |
| Checkpoint progress helper | Pure helper that counts completed checkpoints against the seven-checkpoint total and returns the progress figure shown in the summary line. | Checkpoint progress summary | NEW | new |
| Checkpoint selection controller | Tracks which checkpoint is currently selected for editing and whether a selection exists, so the summary hint and the selected card stay in sync. | Checkpoint grid cards, Checkpoint progress summary | NEW | new |
| Canvas viewport controller | Holds the checkpoint canvas zoom state and applies zoom in, zoom out, and fit-view changes. | Canvas zoom controls | NEW | new |
| Add checkpoint action | Mutation that creates a new checkpoint for the game project and then refreshes the checkpoint store. | Add checkpoint button | NEW | new |
| Execution trace reader | Reads the execution trace entries for the game and exposes their count and open or closed disclosure state for the trace panel. | Execution trace panel | NEW | new |

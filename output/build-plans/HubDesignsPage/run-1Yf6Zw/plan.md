Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubDesignsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Designs Page | The complete approved page. | — | [View](./artboard-0.png) |
| New design button | Primary action button in the page top bar, labeled 'New design' with a plus icon (16x16 svg), sized 136x32. It creates a new design from the page header. | HubDesignsPage | [View](./main-0.png) |
| Design canvas list | Main content list labeled 'Design canvases' with six repeated full-width rows (1152x72 each). Each row is a button showing the canvas name (e.g., 'Tracker inbox page', 'Vault requests page', 'Hub needs you page', 'Model picker dialog', 'Project gate page', 'Hub settings home'), a leading icon tile (32x32 with 16x16 svg), an artboard count ('2 artboards'), and a status label with a small colored dot (8x8). Status labels are 'waiting for review', 'approved 3 Dec', or 'redraw requested'. | HubDesignsPage | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Page title heading | Level-one heading reading "Harness · Designs" in the top bar, 184x24. | HubDesignsPage | new | — | [View](./shared-0.png) |
| Add design button | Button labeled "New design" with a 16x16 icon inside, 136x32. | New design button | new | — | [View](./shared-1.png) |
| Item list | Labeled list named "Design canvases" that holds the canvas rows, 1160x440. | Design canvas list | new | — | [View](./shared-2.png) |
| Canvas list row | Repeated clickable row, 1152x72, showing a canvas title, an artboard count caption, and a status badge. The list shows five of these, one per design canvas. | Item list | new | — | [View](./shared-3.png) |
| Status badge | Small box holding an 8x8 dot and a status text, such as "waiting for review", "approved 3 Dec", or "redraw requested". | Canvas list row | new | — | [View](./shared-4.png) |
| Icon tile | 32x32 square container holding a 16x16 icon, shown at the start of each canvas row. | Canvas list row | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Design canvases list API | Serves the project's design canvases with each canvas's artboard count and review status for the Designs list. | Designs list store | packages/hub/src/routes/api/[...path]/hub-projection-service/hubDesignCanvases.ts | changes |
| Design canvas metadata schema | Validates design canvas records and rejects any record that does not match the expected shape before the list uses it. | Design canvases list API, Designs list store | packages/hub/src/utils/hubSchemas.ts | exists |
| Designs list store | Holds the loaded design canvases for the page, along with loading and error state, and reloads them when needed. | Designs page list | NEW | new |
| Design row display helper | Turns each canvas's metadata into row text: artboard count, review status label, and approval date. | Designs page list | packages/hub/src/utils/networking-security/hub-designs/hubOptions.ts | changes |
| New design action | Creates a new design from the page header button and refreshes the list when it succeeds. | Designs page header | NEW | new |
| Page context services | Provides the page-scoped API, session, and project services that the list store and create action use. | Designs list store, New design action | packages/hub/src/routes/browserContext.ts | exists |

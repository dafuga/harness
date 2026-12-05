Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubExplorerPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Explorer Page | The complete approved page. | — | [View](./artboard-0.png) |
| Top bar | Header row across the top of the content area (1224x72). Contains the 'Harness explorer' page title (h1), a 'Search pages' text input, a 'Filter pages' icon button, and a Refresh button with an icon and the 'Refresh' label. | HubExplorerPage | [View](./main-0.png) |
| Recent activity | Full-width section (1168x72) with a single row showing the latest repository commit. Includes a 40x40 icon tile, the commit message 'f7dc7c2 chore: record resumable live build inventories', the author line 'by Harness Pilot', and the timestamp '3 Dec 23:12' on the right. | HubExplorerPage | [View](./main-1.png) |
| Pages list | Panel (1168x504) headed by the 'Pages' title and the '7 pages' count. Below the header is a stack of seven repeated page rows (each 1160x64). Each row has a 32x32 icon tile, the page title (Home, Tracker overview, Needs you, Plans, Vault requests, Settings, Explorer), its route path (for example /home or /vault/requests), and a last-updated timestamp on the right. | HubExplorerPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading text that titles a block. The Pages list version shows an h2 reading "Pages" with a smaller caption line beneath it reading "7 pages". The Top bar version shows an h1 reading "Harness explorer" with no caption. | Top bar, Pages list | new | — | [View](./shared-0.png) |
| Search input | Text input field showing the placeholder "Search pages" with a search icon at its leading side. The icon is decorative and is not part of the component. | Top bar | new | — | [View](./shared-1.png) |
| Filter icon button | Icon-only button, 40x40, with an accessible label of "Filter pages". It shows a single 16x16 icon and no visible text. | Top bar | new | — | [View](./shared-2.png) |
| Refresh button | Labeled button, 104x40, showing a 16x16 icon followed by the visible text "Refresh". | Top bar | new | — | [View](./shared-3.png) |
| Entry list | Container that holds the repeated entry rows of a page list. In the Pages list it holds 7 entries. | Pages list | new | — | [View](./shared-4.png) |
| Entry row | Repeated row, about 64px tall, with a square icon tile containing a 16x16 icon, a primary text line, a secondary text line, and a timestamp text on the right. In the Pages list the lines read the page title and its path, for example "Home" and "/home", with a timestamp such as "3 Dec 22:40". In Recent activity the lines read a commit message and "by Harness Pilot", with a timestamp such as "3 Dec 23:12". | Recent activity, Pages list | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Explorer pages API client | Fetches the signed-in account's page catalog (page titles, routes, icon keys, last-updated times) and the latest repository commit summary, and re-fetches both when the explorer refreshes. | Pages list section, Recent activity section, Refresh action | NEW | new |
| Explorer state store | Holds the loaded pages, latest commit, loading and error state, current search text, and filter selection for the Harness explorer page. | Header search and filter controls, Pages list section, Recent activity section | NEW | new |
| Page search and filter helper | Pure helper that matches pages against the search text and filter selection and orders them by most recent update. | Pages list section | NEW | new |
| Timestamp and commit formatting helper | Pure helper that formats update times for rows, shortens commit hashes, and trims commit messages for display in the page rows and the recent activity row. | Pages list rows, Recent activity row | NEW | new |
| Refresh action | Re-requests the page catalog and latest commit through the API client, sets the loading state, and keeps the previous data visible if the request fails. | Refresh button | NEW | new |

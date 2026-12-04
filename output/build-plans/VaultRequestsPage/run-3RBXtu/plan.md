Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | VaultRequestsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | VaultRequestsPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Requests Page | The complete approved page. | — | [View](./artboard-0.png) |
| Brokers | A heading with a list of linked broker computers (Atlas-Mac and dcnuc3). Each row shows the computer name and its online state with the time since its last check. | VaultRequestsPage | [View](./main-0.png) |
| Pending requests | A heading with a stack of three tappable pending request items. Each item shows a request title, a detail line, and the seconds remaining: a github.com sign-in needing a verification code (42s), an AWS console approval for dcnuc3 (180s), and a Chrome password import waiting for confirmation (95s). | VaultRequestsPage | [View](./main-1.png) |
| Latest login | A card with the heading 'Latest login · Atlas-Mac' and a summary line saying the latest github.com login came through Atlas-Mac 2 minutes ago. | VaultRequestsPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading text that titles a content block. Shows h2 labels 'Brokers', 'Pending requests', and 'Latest login · Atlas-Mac'. The top-bar h1 'Requests' is also a heading of this kind. | VaultRequestsPage, Brokers, Pending requests, Latest login | new | — | [View](./shared-0.png) |
| Broker list | Group of two broker status rows that sits beneath the 'Brokers' heading. | Brokers | new | — | [View](./shared-1.png) |
| Broker row | One broker entry showing a broker name ('Atlas-Mac' or 'dcnuc3') and that broker's online status with a checked-time. | Broker list | new | — | [View](./shared-2.png) |
| Label and value pair | A broker name text paired with its status text inside a broker row. | Broker row | new | — | [View](./shared-3.png) |
| Status badge | Small status indicator with a dot and text, reading 'Online, checked 12s ago' or 'Online, checked 40s ago'. | Broker row | new | — | [View](./shared-4.png) |
| Pending request list | Group of three pending request rows listed beneath the 'Pending requests' heading. | Pending requests | new | — | [View](./shared-5.png) |
| Pending request row | Full-width button row showing a request title ('Sign in to github.com', 'Open AWS console', 'Import 14 passwords from Chrome'), a detail line beneath it, and a countdown value ('42s', '180s', '95s'). | Pending request list | new | — | [View](./shared-6.png) |
| Done button | Text button labeled 'Done' in the top bar. | VaultRequestsPage | new | — | [View](./shared-7.png) |
| Refresh icon button | Icon-only button with the accessible label 'Refresh requests' and a 16x16 refresh icon, in the top bar. | VaultRequestsPage | new | — | [View](./shared-8.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Vault requests store / API | Holds the broker list, pending vault requests and latest login for the page, keeps the last complete snapshot, and fetches or submits them through the vault requests endpoint. | Brokers section, Pending requests section, Latest login section, Page content | NEW | new |
| Linked broker status reader | Reads the Home view of online computers linked to the signed-in account so each broker's online state and last check time can be shown. | Brokers section | packages/hub/src/services/networking-security/LinkedHomeService.ts | exists |
| Pending request actions | Mutation actions for a pending request: approve, deny, and submit a verification code for a sign-in request, each refreshing the store on completion. | Pending requests section | NEW | new |
| Request timing helper | Pure helpers that format relative check times and remaining request seconds, and order pending requests by how soon they expire. | Brokers section, Pending requests section, Latest login section | NEW | new |
| Refresh requests controller | Controls the manual refresh action and periodic re-reads, tracking in-flight state so repeated refresh taps do not start overlapping reads. | Page header refresh button, Brokers section, Pending requests section | NEW | new |

Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | ProjectGatePage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Project Gate Page | The complete approved page. | — | [View](./artboard-0.png) |
| Open and new project actions | Two adjacent buttons in the page header action group: a primary Open project button with a 16x16 icon (144x40) and a New project button with a 16x16 icon (136x40). They are the entry points for opening an existing project and creating a new one. | ProjectGatePage | [View](./main-0.png) |
| Recent projects list | Section (792x344 area) headed by the h2 'Recent projects' with a 'Project Overview' button at its top right. Below it are five repeated project rows, each a full-width button showing the project name, its path (~/projects/harness, for example), and an opened-at label, plus an on-this-device or not-on-this-device status. Rows that are not on this device show a Clone control. | ProjectGatePage | [View](./main-1.png) |
| Clone control | Small secondary button (56x32) labeled Clone. It appears in the rows of recent projects that are not on this device and is used to clone that project to this device. | ProjectGatePage | [View](./main-2.png) |
| Linked devices prompt | Section (344x176) with a 40x40 icon, a short paragraph telling the user to open Harness on iPhone or the web and sign in with the same Google account, and a Linked devices button (128x40) with a 16x16 icon that opens the linked devices panel. | ProjectGatePage | [View](./main-3.png) |
| Connect shared projects control | Full-width bottom row (1160x32) containing a single Connect shared projects button (176x32). It attaches shared projects to the signed-in account. | ProjectGatePage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Box frame that wraps the linked devices prompt content, holding an icon tile, the instruction text, and the Linked devices button. | Linked devices prompt | new | — | [View](./shared-0.png) |
| Linked devices card | Specific card built from the card frame, showing the sign-in instruction text to open Harness on iPhone or the web and the Linked devices button. | Linked devices prompt | new | — | [View](./shared-1.png) |
| Recent projects heading | Section heading reading Recent projects, shown above the project list. | Recent projects list | new | — | [View](./shared-2.png) |
| Project Overview button | Text button labeled Project Overview, shown in the recent projects heading area. | Recent projects list | new | — | [View](./shared-3.png) |
| Project list | List of recent projects showing five project entries: Harness, Fluora, BuildFlexity, Elan and Nudge. | Recent projects list | new | — | [View](./shared-4.png) |
| Project row | Repeated list entry that shows a clickable button with the project name and path, plus either an opened time or a device status badge. Some rows also include a Clone button. | Project list | new | — | [View](./shared-5.png) |
| Device status badge | Small status tag reading On this device or Not on this device, shown on project rows. | Project row | new | — | [View](./shared-6.png) |
| Clone button | Small button labeled Clone, shown on project rows whose project is not on this device. | Clone control | new | — | [View](./shared-7.png) |
| Open project button | Primary button labeled Open project with a leading icon. | Open and new project actions | new | — | [View](./shared-8.png) |
| New project button | Button labeled New project with a leading icon. | Open and new project actions | new | — | [View](./shared-9.png) |
| Linked devices button | Button labeled Linked devices with a leading icon. | Linked devices prompt | new | — | [View](./shared-10.png) |
| Connect shared projects button | Button labeled Connect shared projects. | Connect shared projects control | new | — | [View](./shared-11.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Recent projects store / API | Reads the signed-in account's recent projects from the personal workspace endpoint and keeps their scope and last-opened state for the gate list. | Recent projects list, Project row open control, Clone controls | packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts | changes |
| Linked computers data source | Reads the Home view of online computers linked to the account, used to decide whether each recent project is on this device and to list linked devices. | Recent projects list device status, Linked devices control | packages/hub/src/services/networking-security/LinkedHomeService.ts | exists |
| Project open, create and clone actions | Calls the project endpoints to open an existing project, create a new one, and clone a project that is not on this device. | Open project control, New project control, Project overview control, Clone controls | packages/hub/src/utils/projects-sessions/browserProjects.ts | exists |
| Shared project connection action | Submits the invitation and connection calls that attach shared projects to the signed-in account from the connect shared projects control. | Connect shared projects control | packages/hub/src/components/projects-sessions/invitation-form/browserProjects.ts | exists |
| Recent project list helper | Pure helper that sorts recent projects by last opened time, derives on-this-device availability, and formats opened-at and path text for each row. | Recent projects list | NEW | new |
| Gate dialog open/close controller | Tracks which gate dialog or linked devices panel is open and closes it after an action completes. | New project control, Open project control, Linked devices control, Connect shared projects control | NEW | new |
| Signed-in account session | Provides the browser session and signed-in account state that gates project actions and scopes the recent projects read. | Recent projects store / API, Project open, create and clone actions | packages/hub/src/lib/stores/projects-sessions/session.svelte.ts | exists |

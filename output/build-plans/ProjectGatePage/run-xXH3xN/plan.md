Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | ProjectGatePage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Project Gate Page | The complete approved page. | — | [View](./artboard-0.png) |
| Intro header | Top bar of the page with the Harness title and icon, the tagline "Understand your project. Design what comes next.", and two primary actions: Open project (with icon) and New project (with icon). | ProjectGatePage | [View](./main-0.png) |
| Recent projects heading | Heading row above the project list with the "Recent projects" title and a "Project Overview" button. | ProjectGatePage | [View](./main-1.png) |
| Project cards | Repeated group of five project cards in the recent projects list. Each card shows a letter avatar, project name, path or device status (On this device or Not on this device), opened time or "No sessions", and session count. Cards A and B show session counts with an icon, cards C and E show an on-device or not-on-device status, and cards D and E show a Clone button when the project is not on this device. | ProjectGatePage | [View](./main-2.png) |
| Linked devices section | Section listing linked devices, with an icon, the sentence "Open Harness on your iPhone or the web and sign in with the same Google account.", a "Linked devices" button, and the "Personal account" label. | ProjectGatePage | [View](./main-3.png) |
| Connect shared projects bar | Footer action bar at the bottom of the main area with a "Connect shared projects" button. | ProjectGatePage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading text element that titles a section. Shown as the page title 'Harness' in the intro header and as 'Recent projects' above the project cards. | Intro header, Recent projects heading | new | — | [View](./shared-0.png) |
| Labeled action button | Button with a text label and a small leading icon. Shown as 'Open project' and 'New project' in the intro header. | Intro header | new | — | [View](./shared-1.png) |
| Text button | Button with a text label and no icon. Shown as 'Project Overview' beside the recent projects heading, 'Linked devices' in the linked devices section, and 'Connect shared projects' in the connect bar. | Recent projects heading, Linked devices section, Connect shared projects bar | new | — | [View](./shared-2.png) |
| Project list | Unordered list container that holds the recent project entries, five in the approved design. | Project cards | new | — | [View](./shared-3.png) |
| Project list item | Single repeated entry in the project list. Each one holds one project tile. | Project list | new | — | [View](./shared-4.png) |
| Project tile | Tappable card-like button, about 184 by 192, that shows a letter avatar, the project name, a folder path or opened time, and a session count or 'No sessions' line. Tiles on devices without the project also show a status badge and a Clone button. | Project list item | new | — | [View](./shared-5.png) |
| Card frame | Bordered or filled box that wraps grouped content. Visible as the surface around the contents of each project tile. | Project tile | new | — | [View](./shared-6.png) |
| Letter avatar | Square tile, about 40 by 40, that shows a single capital letter such as A, B, C, D, or E to identify a project. | Project tile | new | — | [View](./shared-7.png) |
| Status badge | Small text status label with a status role. Shown as 'Not on this device' on the Dune and Ember tiles. | Project tile | new | — | [View](./shared-8.png) |
| Clone button | Small labeled button, about 56 by 32, that reads 'Clone'. Shown on the Dune and Ember tiles, which are not on this device. | Project tile | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Recent projects store | Holds the signed-in account's recent project list with opened times, session counts and whether each project is on this device, and keeps it in step with the personal workspace endpoint. | ProjectGatePage recent projects list, Open project action, Clone project action | packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts | changes |
| Project API client | Calls the signed-in browser's project endpoints for listing, opening, creating and cloning projects, and for connecting shared projects through GitHub. | Recent projects store, Open, create and clone project actions, Connect shared projects action | packages/hub/src/utils/projects-sessions/browserProjects.ts | changes |
| Project list formatting helper | Pure helper that sorts recent projects by last opened, groups them by device location, and derives the opened-time, session-count and on-device or not-on-device text for each card. | Recent projects list, Project card | NEW | new |
| Open, create and clone project actions | Mutation actions that open an existing project, create a new one, or clone a project that is not on this device, then refresh the recent projects list. | Open project button, New project button, Clone buttons on project cards | NEW | new |
| Linked devices reader | Reads the signed-in account's linked computers and their Home state so the Linked devices section can show the current device list. | Linked devices section, Linked devices button | packages/hub/src/components/projects-sessions/hubHomeReads.ts | exists |
| Page dialog open/close controller | Tracks which page dialog is open (New project, Linked devices, Connect shared projects) and opens or closes it from the matching button. | New project button, Linked devices button, Connect shared projects button | NEW | new |
| Page service context | Provides and retrieves the page-scoped API and project services through Svelte context so the page's controls share one set of services. | ProjectGatePage | packages/hub/src/utils/browserContext.ts | exists |

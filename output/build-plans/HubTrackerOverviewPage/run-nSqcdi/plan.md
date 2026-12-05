Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTrackerOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Tracker Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Projects page header | Top bar of the page containing the "Projects" heading and the "New project" button with its plus icon. | HubTrackerOverviewPage | [View](./main-0.png) |
| Project tabs | Segmented tab control with "All" and "Active" tabs that filters the projects shown below. | HubTrackerOverviewPage | [View](./main-1.png) |
| Project card grid | Grid of ten project cards. Each card shows a single-letter avatar, the project name, and an Active status indicator with a dot on the projects that are active. Cards without a status show only the avatar and name. | HubTrackerOverviewPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading element showing the visible text Projects at the top of the page's header area. | Projects page header | new | — | [View](./shared-0.png) |
| New project button | Button labeled New project, with a 16x16 icon and the text New project inside a 152x40 control. | Projects page header | new | — | [View](./shared-1.png) |
| Tab switcher | Tab control with a tab list holding two tabs, All and Active, each showing its text label. | Project tabs | new | — | [View](./shared-2.png) |
| Project list | Repeated list container that holds the project cards, one card per project. | Project card grid | new | — | [View](./shared-3.png) |
| Project card | Repeated row item in the project list: a box showing a letter avatar, the project name, and a status badge on the cards that have one. | Project list | new | — | [View](./shared-4.png) |
| Card frame | Box enclosing the content of a project card. | Project card | new | — | [View](./shared-5.png) |
| Letter avatar | Square 40x40 tile holding a single capital letter that identifies the project. | Project card | new | — | [View](./shared-6.png) |
| Status badge | Small label with an 8x8 mark and the visible text Active, shown on project cards with active status. | Project card | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Projects list API client | Calls the signed-in browser's project endpoints to read the user's projects and submit new ones. | Projects list store, Create-project action | packages/hub/src/utils/projects-sessions/browserProjects.ts | exists |
| Projects list store | Holds the signed-in user's project list with loading and error state, and refreshes it after a project is created. | Projects page controller | NEW | new |
| Project tab filter | Tracks the selected All or Active tab and derives the visible project list from the store's projects. | Projects page controller | NEW | new |
| Project card view helper | Pure helper that derives each project's single-letter avatar and its Active state from a project record. | Projects page controller | NEW | new |
| Create-project action | Mutation action behind the New project button: submits a new project through the API and triggers a store refresh. | Projects page controller | NEW | new |
| Projects page controller | Owns the tracker-overview route page: wires the projects store, tab filter, card view helper, and create action into the page content. | /tracker-overview route page | packages/hub/src/routes/tracker-overview/overviewClient.ts | changes |

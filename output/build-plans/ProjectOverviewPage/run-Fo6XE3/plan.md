Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | ProjectOverviewPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Project Overview Page | The complete approved page. | — | [View](./artboard-0.png) |
| Page header | Top bar of the Projects page showing the 'Projects' title and a 'New project' button with a plus icon on the right. The button opens the create-project flow. | ProjectOverviewPage | [View](./main-0.png) |
| Status filter tabs | Segmented tab list with 'All' and 'Active' tabs for filtering projects by status. 'All' is the default tab in the primary design. Reusable control. | ProjectOverviewPage | [View](./main-1.png) |
| Project card grid | Grid of 10 project cards in a single contiguous list. Each card shows a single-letter avatar initial, the project name, and a status line: 'Active' with an indicator dot, or 'No sessions'. Cards with sessions also show a session count such as '3 sessions' or '1 session'. Cards are the same component repeated per project. | ProjectOverviewPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Projects heading | Heading text reading 'Projects' that serves as the page title inside the top bar. It is the only heading element in the approved primary design. | Page header | new | — | [View](./shared-0.png) |
| New project button | Button labeled 'New project' with a small leading icon. It is the add action for creating a project and is the only button visible in the primary design. | Page header | new | — | [View](./shared-1.png) |
| Segmented filter control | Tab list holding two tab options, 'All' and 'Active', that filter the project cards by status. | Status filter tabs | new | — | [View](./shared-2.png) |
| Card frame | The box that wraps the content of a single project tile. It contains a letter avatar, the project name, a status badge, and a session count caption. | Project card | new | — | [View](./shared-3.png) |
| Project card | Project tile built from the card frame. It shows a letter avatar, the project name, a status badge when the project is active, and a session count caption such as '3 sessions', '1 session', or 'No sessions'. | Project grid list | new | — | [View](./shared-4.png) |
| Project grid list | List container that holds one project card per project. The primary design shows ten projects: Harness, Fluora, BuildFlexity, Elan, Nudge, Harbor, Stepwise, Novaylo, Entrywise, and RNG. | Project card grid | new | — | [View](./shared-5.png) |
| Status badge | Small label reading 'Active' with a leading 8 by 8 dot indicator. It marks a project as active. | Project card | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Projects API client | Reads the signed-in browser's project list and creates new projects through the existing project calls. | Projects overview store, Create-project dialog controller | packages/hub/src/utils/projects-sessions/browserProjects.ts | changes |
| Projects overview store | Holds the loaded project list with loading and error state, and reloads it when the page needs fresh data. | Projects overview page | NEW | new |
| Page services lookup | Retrieves the page-scoped project service from Svelte context so the page reads projects through the shared client. | Projects overview store | packages/hub/src/utils/browserContext.ts | exists |
| Session activity source | Supplies per-project session counts and active state that the project cards summarize. | Projects overview store | packages/hub/src/lib/stores/projects-sessions/session.svelte.ts | changes |
| Project status filter | Holds the selected All or Active filter and applies it as a pure filter over the project list. | Projects overview page | NEW | new |
| Project card view-model helper | Derives each card's avatar initial, active flag, and session-count wording from a project and its session counts. | Projects overview page | NEW | new |
| Create-project dialog controller | Opens and closes the create-project flow from the New project button and hands the result back to the project list. | Projects overview page | NEW | new |

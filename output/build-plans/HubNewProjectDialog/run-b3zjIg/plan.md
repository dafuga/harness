Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubNewProjectDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubNewProjectDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubNewProjectDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub New Project Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Repository picker | Labeled "Repository" field in the upper form group. A button showing the placeholder "Choose a repository" with a trailing chevron icon, full width (472x40). | HubNewProjectDialog | [View](./main-0.png) |
| Project name field | Labeled "Project name" text input below the repository picker, full width (472x40), in the same form group. | HubNewProjectDialog | [View](./main-1.png) |
| Create project button | Full-width primary action button labeled "Create project" (472x48) below the form fields. | HubNewProjectDialog | [View](./main-2.png) |
| Connected account note | Footer text stating "Connected as ada-example. The server checks again that you administer the repository." Sits at the bottom of the dialog body (472x40 text block). | HubNewProjectDialog | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading text "New project" (h2, about 104x24) that titles the dialog. | HubNewProjectDialog | new | — | [View](./shared-0.png) |
| Icon-only close button | Button labeled Close with no visible text, holding a 16x16 icon, about 32x32. | HubNewProjectDialog | new | — | [View](./shared-1.png) |
| Select field button | Full-width button (about 472x40) that shows the placeholder text "Choose a repository" and carries a 16x16 icon. It works as the picker trigger for the repository field. | Repository picker | new | — | [View](./shared-2.png) |
| Text input | Single-line text input field, about 472x40, with no visible value in the approved design. | Project name field | new | — | [View](./shared-3.png) |
| Primary action button | Full-width button labeled "Create project", about 472x48. | Create project button | new | — | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| New project form state | Holds the chosen repository, typed project name, pending and error state for the dialog, and resets them when the dialog closes. | Repository picker, Project name field, Create project button | NEW | new |
| Dialog open/close controller | Opens and closes the New project dialog from the close control and dismissal, and signals the parent when a project is created. | New project dialog, Close button | NEW | new |
| Project name validation helper | Pure helper that validates the project name, suggests a default name from the chosen repository, and decides when Create project is enabled. | Project name field, Create project button | NEW | new |
| Browser projects API client | Exposes the signed-in browser's calls to list the repositories the account can use and to create a project in the selected repository. | Repository picker, Create project action | packages/hub/src/components/projects-sessions/invitation-form/browserProjects.ts | changes |
| Create project action | Submits the selected repository and project name to the server, tracks the in-flight request, surfaces failures, and hands off to the new project on success. | Create project button | NEW | new |
| Signed-in account source | Supplies the signed-in browser session so the footer can show which account is connected. | Connected account note | packages/hub/src/routes/+layout.ts | exists |

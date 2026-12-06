Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubMembersPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Members Page | The complete approved page. | — | [View](./artboard-0.png) |
| Members title and invite | Top bar of the members page: the h1 title 'Members of Harness' (264x32) and the 'Invite someone' button (160x40) with its text and 16x16 icon, spanning about 1112x40 inside the main content area. | HubMembersPage | [View](./main-0.png) |
| Members list | The people list under a People heading, with an All projects filter dropdown in the heading row. It holds a stack of member entries, each showing an avatar, the member name, a sign-in, join, or invite status line, and a role label. The sample entries show an Owner who signed in with Google, a Maintainer who joined 12 Nov, and a Viewer whose invite is Pending (invited 2 days ago). | HubMembersPage | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Labeled icon button | Header action button with a leading 16x16 icon and the label Invite someone, sized 160x40. | Members title and invite | reuse | LabeledIconButton | [View](./shared-0.png) |
| Select field button | Compact project scope dropdown that shows the current filter value, All projects, with a trailing chevron. | Members list | adapt | SelectFieldButton | [View](./shared-3.png) |
| Icon tile | Square tile holding a person glyph as the avatar placeholder for each member row. | Members list | reuse | IconTile | [View](./shared-4.png) |
| Member row | Repeated list row with an icon tile, member name, a secondary detail line, and a trailing role or status chip. | Members list | adapt | CanvasListRow | [View](./shared-5.png) |
| Role chip | Pill label showing a member's role: Owner, Maintainer, or Viewer. | Members list | reuse | StatusChip | [View](./shared-6.png) |
| Status badge | Pill beside a member name showing the Pending state. | Members list | reuse | StatusBadge | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| current hub data source | Supplies the active hub's name and identifier so the members page heading can show which hub's members are listed. | HubMembersPage header title | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | changes |
| member invite action | Starts the invite flow for the current hub when the invite control in the members page header is activated. | HubMembersPage header invite control | packages/hub/src/components/projects-sessions/invitation-form/browserProjects.ts | changes |
| member project filter | Holds the project selection that narrows the members list, defaulting to all projects. | HubMembersPage project control (phone layout) | NEW | new |
| hub member list data source | Loads every person attached to the current hub, both active members and pending invitees, with name, role, membership state, join or invite date, and the sign-in provider for the signed-in user. Applies the active project filter and returns people in the order they are shown. | People section | packages/hub/src/utils/projects-sessions/browserProjects.ts | changes |
| member role catalog | Defines the hub roles (owner, maintainer, viewer) and their display names, so every member row labels its role from one shared mapping. | People section | NEW | new |
| member date formatter | Formats join dates as a short day and month, and invite times as a relative day count, for member rows. | People section | NEW | new |
| member row detail resolver | Chooses each person's secondary line: the sign-in provider for the signed-in user's own row, the join date for active members, and the invite date for pending invitees. | People section | NEW | new |

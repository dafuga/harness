Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubMembersPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Members Page | The complete approved page. | — | [View](./artboard-0.png) |
| Members top bar | Top bar of the members page showing the page title 'Members of Harness' and the 'Invite someone' button. | HubMembersPage | [View](./main-0.png) |
| Invite someone button | Button labeled 'Invite someone' with an icon. Starts an invitation for a new person to join the hub. | HubMembersPage | [View](./main-1.png) |
| People list section | Section headed 'People' that holds the 'All projects' filter and the list of member rows, one row per person. | HubMembersPage | [View](./main-2.png) |
| All projects filter | Filter labeled 'All projects' with an icon, shown alongside the 'People' heading. Limits the people list to a chosen project scope. | HubMembersPage | [View](./main-3.png) |
| Member row | Repeated row for each person (three in the approved design). Shows an avatar icon, the person's name, a detail line (sign-in method, join date, or invite date), and a role label. A pending person also shows a 'Pending' label next to the name. | HubMembersPage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Action button | Text button that shows a text label and a 16x16 icon. Covers primary, secondary and plain variants. The approved design shows it as the Invite someone button (160x40) and as the plain All projects control. | Members top bar, Invite someone button, All projects filter | reuse | LabeledIconButton | [View](./shared-0.png) |
| Member list | List of member entries in the People list section. The approved design shows three member rows in it. | People list section | new | — | [View](./shared-1.png) |
| Member list row | Repeated wide strip (1112x72 in the design) for one member. Holds an icon card, the member's name with a sub-caption line, and one or more role or status tags. The approved design shows three instances. | Member list, Member row | new | — | [View](./shared-2.png) |
| Role and status tag | Short text tag, 24px tall in the design, that shows a member role (Owner, Maintainer, Viewer) or an invite status (Pending). Appears inside member rows. | Member row | reuse | StatusBadge | [View](./shared-3.png) |
| Icon card | Boxy card, 40x40 in the design, that holds a 24x24 icon. One per member row. | Member row | new | — | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Hub membership API | Loads the hub's members with their role, sign-in method, join or invite date and pending state, plus the project list used for scope filtering, for the signed-in browser. | Hub members store, Project scope filter state | packages/hub/src/utils/projects-sessions/browserProjects.ts | exists |
| Hub members store | Holds the loaded member list with its loading and error state, and reloads it after an invitation is sent. | People list section, Member invitation action | NEW | new |
| Member invitation action | Sends an invitation to a new person through the signed-in browser's invitation call, then asks the members store to reload. | Invite someone button | packages/hub/src/components/projects-sessions/invitation-form/browserProjects.ts | exists |
| Project scope filter state | Holds the project scope selected for the People list, starting at all projects, using the project options supplied by the membership API. | All projects filter, People list section | NEW | new |
| Member list filter and sort helper | Pure helper that narrows the member list to the selected project scope and sorts people for display. | People list section | NEW | new |
| Member date and status formatter | Pure formatter that turns each person's role and pending state into labels, join dates into short dates, invitation dates into relative time, and sign-in methods into readable text. | Member row | NEW | new |

Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubMembersPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Reuse the shared PageHeader for the project members title, passing the existing Invite action in its caller-owned actions slot. | HubMembersPage | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-page-header.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Members Page | The complete approved page. | — | [View](./artboard-0.png) |
| Invite someone button | Reusable control in the PageHeader actions slot, labeled 'Invite someone' with a leading icon. It opens the invite dialog. Covers e43, its text, and its icon (e44). | HubMembersPage | [View](./main-0.png) |
| Member list heading | Compose the shared SectionHeading and ProjectFilter for the People list. Keep the current All projects destination available through a caller-provided href. Match the approved desktop row at e47: 56px height, 20px inline padding, 17px semibold heading, 14px medium scope label with a 6px gap to its chevron, surface background and the card's rounded top edge. Phone uses a 52px row, a 16px bold title, a 44px scope touch target, and no chevron. | HubMembersPage | [View](./main-1.png) |
| Member row | Repeated row for each member in the list (three instances on the primary design). Each row has a circular avatar icon, the member's name with a detail line (such as 'Signed in with Google', 'Joined 12 Nov', or 'Invited 2 days ago'), and a role label on the right (Owner, Maintainer, or Viewer). A pending invitation also shows a 'Pending' status tag next to the name. Covers e52, e62, and e72 with their children. | HubMembersPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Primary action button | Button sized 160x40 showing a 16x16 icon and the visible text 'Invite someone'. | Invite someone button | new | — | [View](./shared-0.png) |
| Project filter | Control showing the visible text 'All projects' (72x16) with a 16x16 icon, placed beside the People heading. | Member list heading | new | — | [View](./shared-1.png) |
| Section heading | Heading reading 'People' at 56x24 that titles the member list. | Member list heading | new | — | [View](./shared-2.png) |
| People list | Container for the member list, holding the People heading row and the repeated person rows. Rough size 1112x280. | HubMembersPage | new | — | [View](./shared-3.png) |
| Person list item | Repeated member row, rough size 1112x72. Shows an avatar, a name with a secondary line (sign-in method, join date, or invite time), and one or more role or status badges. | Member row | new | — | [View](./shared-4.png) |
| Avatar | 40x40 container holding a 24x24 icon, shown in each member row. | Member row | new | — | [View](./shared-5.png) |
| Role and status badge | Small labeled tag, 24 high, showing text such as Owner, Maintainer, Viewer, or Pending. | Member row | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Membership API client | Calls the project, membership and invitation endpoints for the signed-in browser to read the member list and send invitations. | Members store, Create-invite action | packages/hub/src/components/projects-sessions/invitation-form/browserProjects.ts | exists |
| Membership server routes | Serves the signed-in browser's membership read and invitation calls for the Members page. | Membership API client | packages/hub/src/routes/browserProjects.ts | exists |
| Members store | Holds the loaded members and pending invitations for the workspace, with loading and error state, and refreshes after an invite is sent. | Members list content, Member list grouping helper | NEW | new |
| Project scope filter state | Holds the selected project scope for the member list, defaulting to all projects, and exposes setting and resetting it. | Members list content, Member list grouping helper | NEW | new |
| Member list grouping helper | Pure helper that filters members by the selected project scope and orders them by role, placing pending invitations after active members. | Members list content | NEW | new |
| Membership display formatter | Pure helper that turns membership dates into join and invite wording and maps roles and pending status to display labels. | Members list content | NEW | new |
| Invite dialog open/close controller | Tracks whether the invite dialog is open and resets its state when it opens or closes from the Invite someone button. | Invite someone button, Create-invite action | NEW | new |
| Create-invite action | Submits a new invitation through the membership API client and refreshes the members store on success or reports failure. | Invite dialog open/close controller | NEW | new |

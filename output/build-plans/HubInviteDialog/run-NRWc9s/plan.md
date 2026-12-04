Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubInviteDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubInviteDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubInviteDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Invite Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Email field | Email address input group with its required-field label and asterisk marker (e74: label e75 with text 'Email' and required marker e76, plus input e77). Spans the full dialog body width at about 472x64. | HubInviteDialog | [View](./main-0.png) |
| Role selector | Role choice control group (e78): 'Role' label (e79), a button trigger (e80) showing the current role 'Comment · read and leave comments' with a chevron icon (e82), and a listbox (e84) of three selectable role options: Write, Comment, and Read. Each option shows the role name with its description. The listbox is about 472x136. | HubInviteDialog | [View](./main-1.png) |
| Create invitation footer | Dialog footer (e90) containing the primary 'Create invitation' button (e91) at about 152x40, sized within a 520x80 footer area. | HubInviteDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Invite title heading | Section heading h2 reading 'Invite someone' at the top of the dialog, 136x24. | HubInviteDialog | new | — | [View](./shared-0.png) |
| Close icon button | Icon-only button with accessible label 'Close', 32x32, containing a 16x16 icon, placed in the dialog's top bar. | HubInviteDialog | new | — | [View](./shared-1.png) |
| Email text input | Single-line text input, 472x48, below the 'Email' label with a required asterisk, used to enter the invitee's email address. | Email field | new | — | [View](./shared-2.png) |
| Role dropdown trigger | Button-styled dropdown trigger, 472x48, showing the currently selected role text 'Comment · read and leave comments' with a 16x16 icon, and controlling the role listbox. | Role selector | new | — | [View](./shared-3.png) |
| Role option list | Listbox, 472x136, holding the selectable role options Write, Comment and Read. | Role selector | new | — | [View](./shared-4.png) |
| Role option row | Repeated option item, 464x40, showing a role name and its description text, such as 'Write · read, comment and ask AI', 'Comment · read and leave comments' and 'Read · browse only'. The Comment row also shows a 16x16 icon. | Role option list | new | — | [View](./shared-5.png) |
| Create invitation button | Primary action button labeled 'Create invitation', 152x40, sitting in the dialog's footer. | Create invitation footer | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Invite form state controller | Holds the invite form's email, selected role, field error and submitting state, and resets them when the dialog closes. | HubInviteDialog email input, HubInviteDialog role listbox, Create invitation button | NEW | new |
| Invite role and email rules helper | Pure helper that defines the selectable invitation roles with their descriptions and checks that an email address is well formed. | Invite form state controller, HubInviteDialog role listbox | NEW | new |
| Invitation API client | Exposes the signed-in browser's create-invitation call for project membership. | Create-invitation action | packages/hub/src/components/projects-sessions/invitation-form/browserProjects.ts | exists |
| Create-invitation action | Validates the form, submits the invitation for the selected project and role, reports success or failure, and closes the dialog on success. | Create invitation button | NEW | new |
| Invite dialog open and close controller | Controls whether the invite dialog is open and clears form state when it is dismissed or after an invitation is created. | HubInviteDialog close button, HubInviteDialog open trigger | NEW | new |
| Project services context | Retrieves the page-scoped project service from Svelte context so the invite action can reach the signed-in project. | Create-invitation action | packages/hub/src/utils/browserContext.ts | exists |

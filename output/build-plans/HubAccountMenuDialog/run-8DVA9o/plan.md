Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubAccountMenuDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubAccountMenuDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubAccountMenuDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Account Menu Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Account summary | Top block of the menu (400x88) showing a 48x48 avatar icon and the signed-in account name "Ada Example" (96x24). | HubAccountMenuDialog | [View](./main-0.png) |
| Account navigation list | Vertical list (400x280) of four repeated menu entries, each 368x64 with a 32x32 icon container, a 16x16 icon, and a visible label: Projects, Devices, Settings, and Download. | HubAccountMenuDialog | [View](./main-1.png) |
| Sign-out footer | Bottom block (400x96) containing a full-width "Sign out" button (352x48) with a 16x16 icon and its visible text. | HubAccountMenuDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Menu heading | Level-2 heading reading "Menu", about 48x24, shown in the dialog's top bar. | HubAccountMenuDialog | new | — | [View](./shared-0.png) |
| Close icon button | Icon-only button with the accessible label "Close", about 40x40, containing a 16x16 icon. | HubAccountMenuDialog | new | — | [View](./shared-1.png) |
| User avatar | Span about 48x48 holding a 24x24 icon, shown as the placeholder avatar for the signed-in account. | Account summary | new | — | [View](./shared-2.png) |
| Menu link list | Unordered list of navigation entries, about 400x280, with four rows: Projects, Devices, Settings, and Download. | Account navigation list | new | — | [View](./shared-3.png) |
| Menu link row | Repeated list item, about 368x64, wrapping a link. Each row shows a 32x32 icon container with a 16x16 icon, a text label, and a 16x16 icon after the label. Instances: Projects, Devices, Settings, Download. | Menu link list | new | — | [View](./shared-4.png) |
| Sign out button | Full-width button labelled "Sign out", about 352x48, with a 16x16 icon alongside the label. | Sign-out footer | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Account session store | Holds the signed-in account's display name and avatar for the menu and exposes the current session that sign-out ends. | Account summary in the account menu, Sign-out action | packages/hub/src/lib/stores/projects-sessions/session.svelte.ts | changes |
| Sign-out action | Ends the current browser session, clears account state from the session store, and returns the user to the signed-out view. | Sign out button | NEW | new |
| Account menu destinations helper | Defines the Projects, Devices, Settings, and Download entries with their targets and marks the entry matching the current route as active. | Account menu navigation list | NEW | new |
| Account menu open/close controller | Tracks whether the account menu is open and closes it from the close button, the Escape key, an outside click, or after a navigation choice. | Account menu dialog, Close button | NEW | new |
| Mac download endpoint | Streams the vetted Mac archive that the Download menu entry links to. | Download menu entry | packages/hub/src/routes/downloads/[asset]/+server.ts | exists |

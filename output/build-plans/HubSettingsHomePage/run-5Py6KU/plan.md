Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubSettingsHomePage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Settings Home Page | The complete approved page. | — | [View](./artboard-0.png) |
| Account card | Account section at the top of the settings content column. Shows the signed-in user's name (Daniel Fugere), a status indicator, and the sign-in provider text (Signed in with Google), with a Sign out button on the right. The header with the Settings title is excluded because it belongs to the shared page header. | HubSettingsHomePage | [View](./main-0.png) |
| Settings destinations list | Vertical list of settings destination rows below the account card. Rows in order: Projects, Devices (3 paired), Vault (2 requests waiting), Needs you inbox, Plans and schedule, Agent settings, Design options (3 designs), and Download apps. Each row has a label, an optional count summary line under the label, and a trailing chevron icon. Design options is a non-link row, and the other rows are links. The repeated rows are grouped into this one section. | HubSettingsHomePage | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Content card frame | Rectangular 696x72 box that groups the account content, with the signed-in status line and the Sign out button inside it. | Signed-in account panel | new | — | [View](./shared-0.png) |
| Signed-in account panel | The Account card built from the content card frame, 696x72. It shows the signed-in user name, the Signed in with Google status, and the Sign out button. | Account card | new | — | [View](./shared-1.png) |
| Signed-in status badge | Status line, 256x24, with the user name, an 8x8 dot, and the text Signed in with Google. The dot sits between the name and the status text. | Signed-in account panel | new | — | [View](./shared-2.png) |
| Sign out button | Button, 104x32, with a 16x16 icon and the text Sign out. | Signed-in account panel | new | — | [View](./shared-3.png) |
| Destinations menu | List container, 696x448, holding eight destination rows: seven links and one plain block for Design options. | Settings destinations list | new | — | [View](./shared-4.png) |
| Destination row | Repeated row, 696x48 or 696x72, showing a label, an optional count caption, and a 16x16 icon. Rows link to Projects, Devices, Vault, Needs you inbox, Plans and schedule, Agent settings, and Download apps; Design options is a plain block. | Destinations menu | new | — | [View](./shared-5.png) |
| Label and value pair | A label with a smaller count caption beneath it, such as Devices with 3 paired, Vault with 2 requests waiting, and Design options with 3 designs. | Destination row | new | — | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Settings home summary store | Holds the settings home state: account identity, paired device count, waiting request count and design count, plus loading and error states for each summary. | HubSettingsHomePage account section, HubSettingsHomePage destinations list | NEW | new |
| Signed-in account session | Supplies the signed-in browser session, including the account name and sign-in provider shown in the account card. | HubSettingsHomePage account section | packages/hub/src/routes/+layout.ts | exists |
| Sign-out action | Ends the signed-in browser session, clears cached account data, and returns the page to the signed-out state. | HubSettingsHomePage account section sign-out button | NEW | new |
| Paired devices read | Reads the signed-in account's sync state so the Devices destination can report how many devices are paired. | Settings home summary store | packages/hub/src/routes/api/sync/syncAccount.ts | exists |
| Hub Home open asks source | Shares the single Hub Home reading so the Needs you inbox destination can report how many requests are waiting. | Settings home summary store | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |
| Settings destinations helper | Pure helper that defines the ordered list of settings destinations and formats each destination's count into its summary text, including singular and plural forms. | HubSettingsHomePage destinations list | NEW | new |

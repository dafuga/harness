Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | VaultSettingsPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | VaultSettingsPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Settings Page | The complete approved page. | — | [View](./artboard-0.png) |
| Vault settings title | Main page heading 'Vault settings' at the start of the top bar. | VaultSettingsPage | [View](./main-0.png) |
| Trusted computer count | Count line '3 computers trusted' with a small status dot in the top bar. Shows how many computers are trusted through the account. | VaultSettingsPage | [View](./main-1.png) |
| Backup button | Button labeled 'Backup' with a 16px icon, first control in the Vault actions group. Pressing it starts a vault backup. | VaultSettingsPage | [View](./main-2.png) |
| Notifications button | Button labeled 'Notifications' with a 16px icon, second control in the Vault actions group. Pressing it opens the owner's notification settings. | VaultSettingsPage | [View](./main-3.png) |
| Trusted computers list | Labeled list 'Your computers trusted via your account' with one repeated row per trusted computer. Each row shows a 24px icon in a 48px tile, the computer name, a last seen or last synced line, and a connection status label with a dot. The design shows Studio Mac (Active now, Connected), Atlas Book (Synced 2 min ago, Connected), and Birch Mini (Seen 1 hour ago, Idle). | VaultSettingsPage | [View](./main-4.png) |
| Trust and backup footnote | Single line of helper text below the list: 'Trusted via your Google account · Last backup not recorded'. | VaultSettingsPage | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Status badge | Bounded badge with a small dot and short status text, such as "Connected" or "Idle" on the trusted computer cards and the "3 computers trusted" count. | Trusted computer count, Trusted computer card | reuse | StatusBadge | [View](./shared-0.png) |
| Action button | Button that shows a text label together with a small icon. Covers primary, secondary and plain variants. Shown as "Backup" and "Notifications". (Size variant: 155x44) (Style variant: Notifications [bg:rgb(228, 232, 237);fg:rgb(13, 26, 38);border:rgb(178, 184, 191)]) | Backup button, Notifications button | adapt | LabeledIconButton | [View](./shared-1.png) |
| Card list | List whose items are trusted computer cards, one card per list item. | Trusted computers list | adapt | ItemList | [View](./shared-2.png) |
| Trusted computer card | Card for one trusted computer. It holds an icon tile, a label and value pair giving the computer name and its activity text (such as "Active now" or "Synced 2 min ago"), and a status badge (such as "Connected" or "Idle"). It is built on a card frame. | Card list | new | — | [View](./shared-3.png) |
| Card frame | Box surface that wraps a card's content, drawn around each trusted computer card. | Trusted computer card | reuse | CardFrame | [View](./shared-4.png) |
| Icon tile | Square tile holding one icon glyph, shown inside each trusted computer card. | Trusted computer card | reuse | IconTile | [View](./shared-5.png) |
| Label and value pair | Pair of a label text and a value text. In the trusted computer card, the computer name is the label and its activity text is the value. | Trusted computer card | reuse | LabelValuePair | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Trusted computers reads | Reads the computers linked to the signed-in account, including ones not online right now, with each computer's connection state and its last seen or last synced time. | Trusted computers list, Trusted computer count | packages/hub/src/components/projects-sessions/hubHomeReads.ts | changes |
| Vault status store / API | Loads the vault summary for this page: the account's trust method and the last backup record, and keeps the last complete snapshot while it refreshes. | Trust and backup footnote | NEW | new |
| Vault backup action | Starts a vault backup when Backup is pressed, tracks its pending and failed states, and refreshes the last backup record once it finishes. | Backup button | NEW | new |
| Notification settings action | Opens notification settings from the Notifications button and reads or saves the owner's notification settings. | Notifications button | packages/hub/src/routes/api/push/+server.ts | exists |
| Computer status formatter | Pure helper that turns each computer's connection state and last seen or last synced time into its status label and relative time text, and builds the trusted-count text. | Trusted computers list, Trusted computer count | NEW | new |

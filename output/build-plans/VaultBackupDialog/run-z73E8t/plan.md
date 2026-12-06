Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | VaultBackupDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | VaultBackupDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | VaultBackupDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | VaultBackupDialog | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-3.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Backup Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Encryption and export status | Note with an icon stating that the backup is encrypted to this device's key before it is saved, and that the last export is not recorded. | VaultBackupDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Select field button | Combobox field showing the selected recovery device (Studio Mac) with a leading icon and a trailing chevron. | Labeled form row | reuse | SelectFieldButton | [View](./shared-0.png) |
| Labeled form row | Field group with the 'Recovery device' label stacked above the select control. | VaultBackupDialog | reuse | LabeledFormRow | [View](./shared-1.png) |
| Details list | Definition list grouping the backup detail rows for Device ID and backup public-key fingerprint. | VaultBackupDialog | reuse | DetailsList | [View](./shared-2.png) |
| Label-value pair | Label stacked above its value, repeated for Device ID and backup public-key fingerprint. | Details list | reuse | LabelValuePair | [View](./shared-3.png) |
| Text button | Text-style button for the Cancel action in the dialog footer. Also covers "Export backup". (Size variant: 140x45) (Style variant: Export backup [bg:rgb(110, 97, 47);fg:rgb(255, 255, 255);border:rgb(110, 97, 47)]) | VaultBackupDialog | reuse | TextButton | [View](./shared-4.png) |
| VaultBackupDialog button | The button inside VaultBackupDialog, reading "Close". | VaultBackupDialog | reuse | IconOnlyCloseButton | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Vault backup export controller | Dialog logic for exporting a vault backup. Holds the selected recovery device and whether an export is running, loads the time of the last export, starts the export to the selected device when it is confirmed, saves the resulting encrypted backup, and dismisses the dialog without exporting when it is cancelled or closed. | VaultBackupDialog | NEW | new |
| Vault backup API client | Remote requests that create an encrypted vault backup addressed to a chosen recovery device and read the record of the most recent export, which is absent when no export has been made. | Vault backup export controller | NEW | new |
| Recovery device store | Source of the recovery devices that can receive a vault backup, each with a display name, a device ID, and a backup public-key fingerprint. | Vault backup export controller | NEW | new |
| Backup detail formatter | Helper that turns device IDs, backup public-key fingerprints, and the last export time into the display text used in the dialog, including the fallback text when no export has been recorded. Fingerprints are shown in grouped four-character blocks. | VaultBackupDialog | NEW | new |
| Active vault store | Source of the name of the currently open vault, used in the dialog's introductory text. | VaultBackupDialog | NEW | new |

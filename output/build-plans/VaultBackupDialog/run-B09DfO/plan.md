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
| Recovery device picker | Labeled "Recovery device" control: a full-width button showing the chosen device, "Studio Mac", with an icon before and after the name. Used to choose which linked computer receives the encrypted backup. | VaultBackupDialog | [View](./main-0.png) |
| Recovery device details | Description list for the chosen recovery device with two grouped term-value pairs: "Device ID" with "HX-7K2Q-4M9P-0D15", and "Backup public-key fingerprint" with "9f3a 1c7e 04bd 52e8 a6f1 7c0d 3b9e 2d18". | VaultBackupDialog | [View](./main-1.png) |
| Last export note | Note with a leading icon and the text "Encrypted to this device's key before it is saved. Last export: not recorded." | VaultBackupDialog | [View](./main-2.png) |
| Footer actions | Footer row with a "Cancel" button and an "Export backup" button. Cancel closes the dialog; Export backup runs the export to the chosen recovery device. | VaultBackupDialog | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Select field button | Button showing the currently chosen recovery device name, Studio Mac, with two small icons. Used to pick the recovery device. Also covers "Cancel". Also covers "Export backup". (Size variants: 90x45, 140x45) (Style variant: Export backup [bg:rgb(110, 97, 47);fg:rgb(255, 255, 255);border:rgb(110, 97, 47)]) | Recovery device picker, Footer actions | reuse | SelectFieldButton | [View](./shared-0.png) |
| Device details list | List of details for the chosen recovery device, holding two entries: Device ID and Backup public-key fingerprint. | Recovery device details | reuse | DetailsList | [View](./shared-1.png) |
| Label value pair | Repeated entry pairing a label, such as Device ID or Backup public-key fingerprint, with its value text, such as the device ID or the spaced hex fingerprint. | Device details list | reuse | LabelValuePair | [View](./shared-2.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Recovery device options source | Supplies the computers linked to the signed-in account as recovery-device choices, each with its device ID and backup public-key fingerprint. | Recovery device picker, Recovery device details | packages/hub/src/services/networking-security/LinkedHomeService.ts | changes |
| Vault backup API | Client for the vault backup endpoints: reads the vault's last recorded export and submits the encrypted export to the chosen recovery device. | Last export note, Export backup button | NEW | new |
| Browser device key for backup encryption | Supplies this browser's device key pair so the backup is encrypted to this device's key before it is saved. | Export backup button | packages/hub/src/utils/networking-security/browserDeviceKeys.ts | exists |
| Export backup action | Runs the export for the chosen recovery device: encrypts the vault with this device's key, submits it through the backup API, and reports success or failure to the dialog state. | Export backup button | NEW | new |
| Export dialog state controller | Holds the chosen recovery device and the export's pending and error state, and opens, resets, and closes the dialog on Close, Cancel, or a successful export. | Recovery device picker, Close button, Cancel button, Export backup button | NEW | new |
| Backup fingerprint and last-export formatter | Pure helper that groups the backup public-key fingerprint into four-character blocks and words the last-export line, falling back to not recorded when no export exists. | Backup public-key fingerprint, Last export note | NEW | new |

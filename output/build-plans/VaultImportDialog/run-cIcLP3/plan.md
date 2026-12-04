Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | VaultImportDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-0.png) |
| Page header | PageHeader | Shared header strip with title and actions. | VaultImportDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Import Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Import summary | Import heading and the read-only Broker, Source, Entries and Time left rows. | VaultImportDialog | [View](./main-0.png) |
| Services | Services heading with the read-only service name row. | VaultImportDialog | [View](./main-1.png) |
| Request actions | Primary and destructive decision controls. The mock fixture simulates both actions. | VaultImportDialog | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Detail section heading | The Import and Services headings that title their read-only groups. | Import summary, Services | new | — | [View](./shared-0.png) |
| Detail group frame | The bordered surface around a group of label and value rows. | Import summary, Services | new | — | [View](./shared-1.png) |
| Detail label and value row | A read-only label paired with the broker, source, entry count, time left or service name. | Import summary, Services | new | — | [View](./shared-2.png) |
| Face ID import button | Primary action labelled Import with Face ID. Select a shared primary button for implementation; testing records a mock choice only. | Request actions | new | — | [View](./shared-3.png) |
| Deny button | Destructive Deny action. Select a shared destructive button for implementation; testing records a mock choice only. | Request actions | new | — | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Mock import request source | Supplies synthetic broker, source, entry count and service metadata only. It has no live account or credentials. | Import summary, Services | NEW | new |
| Time-left formatter | Formats the remaining time from deterministic synthetic inputs. | Import summary | NEW | new |
| Mock dialog controller | Controls open and dismiss state for the request preview without recording a live decision. | VaultImportDialog | NEW | new |
| Mock decision handler | Records simulated import or denial outcomes without biometrics, account access, network operations or credential handling. | Request actions | NEW | new |

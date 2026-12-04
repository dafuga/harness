Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Import Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Request header | Password import request title and dismiss control. Use the existing dialog header and close control where applicable. | VaultImportDialog | [View](./main-0.png) |
| Import summary | Read-only section with Broker, Source, Entries and Time left label–value rows in one group. | VaultImportDialog | [View](./main-1.png) |
| Services | Read-only Services section with a service name row. | VaultImportDialog | [View](./main-2.png) |
| Request actions | Import with Face ID and Deny actions, using shared primary and destructive buttons. Fixtures simulate both choices without a live action. | VaultImportDialog | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Dialog panel frame | The bordered dialog panel that holds the request and its actions. Implementation should reuse shared DialogFrame. | VaultImportDialog | new | — | [View](./shared-0.png) |
| Dialog title heading | Password import request heading within the dialog header. Use the existing PageHeader treatment where applicable. | Request header | new | — | [View](./shared-1.png) |
| Close icon button | An accessible Close icon action within the dialog header. Reuse an existing icon button. | Request header | new | — | [View](./shared-2.png) |
| Detail section heading | The small Import and Services headings that identify their read-only groups. | Import summary, Services | new | — | [View](./shared-3.png) |
| Detail group frame | The bordered surface enclosing a group of label and value rows. | Import summary, Services | new | — | [View](./shared-4.png) |
| Detail label and value row | A read-only label paired with the broker, source, entry count, time left, or service name. | Import summary, Services | new | — | [View](./shared-5.png) |
| Face ID import button | Primary Import with Face ID action. Reuse a primary button and simulate the decision in the fixture. | Request actions | new | — | [View](./shared-6.png) |
| Deny button | Destructive Deny action. Reuse a destructive button and simulate the decision in the fixture. | Request actions | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Status |
| --- | --- | --- | --- |
| Import request summary | Read-only broker, source, entry count and time remaining. Use only synthetic request metadata in the mock fixture. | Import summary | Implied by design |
| Services in the request | Read-only service names or domains included in the mock request. No account data or credentials are displayed. | Services | Implied by design |
| Dismiss dialog | The close control dismisses the mock dialog without a decision. | Request header | Implied by design |
| Mock import decision | Import with Face ID records a simulated choice only. It never invokes biometrics, imports credentials, or contacts a Vault account. | Request actions | Implied by design |
| Mock denial decision | Deny records a synthetic rejection without a live action. | Request actions | Implied by design |

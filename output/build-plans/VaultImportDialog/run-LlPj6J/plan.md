Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Vault Import Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Header | Dialog title bar with the heading 'Password import request'. The close button is a shared dialog control and is excluded. | VaultImportDialog | [View](./main-0.png) |
| Import summary | Heading 'Import' followed by four repeated label/value rows: Broker (Studio Mac), Source (Grok Bot), Entries (1), and Time left (42s). The repeated rows form one section. | VaultImportDialog | [View](./main-1.png) |
| Services | Heading 'Services' followed by one requested service entry with the label 'Service name' and the value 'example.com'. | VaultImportDialog | [View](./main-2.png) |
| Action row | Contains the 'Import with Face ID' and 'Deny' buttons for responding to the import request. | VaultImportDialog | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Icon button | Icon-only button in the dialog header with the accessible label Close. It shows only a small close glyph and no visible text. Matches the existing IconOnlyCloseButton primitive. | Header | reuse | IconOnlyCloseButton | [View](./shared-0.png) |
| Card frame | Boxed container around grouped content in the dialog body. It is the frame that the Import summary and Services groups sit in. Matches the existing CardFrame primitive. | Detail card | reuse | CardFrame | [View](./shared-1.png) |
| Detail card | Titled card built from the card frame, holding a section heading and label value pairs. The Import summary group shows Broker, Source, Entries and Time left pairs. The Services group shows a Service name pair. | Import summary, Services | new | — | [View](./shared-2.png) |
| Label value pair | A label text paired with its value text, such as Broker with Studio Mac, Time left with 42s, or Service name with example.com. Matches the existing LabelValuePair primitive. | Detail card | reuse | LabelValuePair | [View](./shared-3.png) |
| Action button | Labeled button for dialog actions, covering primary, secondary and plain variants. It shows Import with Face ID and Deny in the action area. (Style variant: Deny [bg:rgb(250, 252, 254);fg:rgb(161, 24, 31);border:rgb(232, 160, 163)]) | Action row | reuse | TextButton | [View](./shared-4.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Password import request store / API | Loads the pending password import request and holds its requesting source, broker device, entry count, expiry deadline, requested services and current status for the dialog. | VaultImportDialog import summary section, VaultImportDialog services section, VaultImportDialog action row | NEW | new |
| Request expiry timer controller | Tracks the seconds remaining until the request's expiry deadline and signals when the request has lapsed. | VaultImportDialog import summary section | NEW | new |
| Requested services helper | Pure helper that normalizes the requested service entries (service name and host) into a stable, display-ready order. | VaultImportDialog services section | NEW | new |
| Device biometric confirmation | Requests the device biometric check that must succeed before an approval of the import request is submitted. | VaultImportDialog action row | NEW | new |
| Import decision actions | Submits the approve or deny decision for the pending import request, with approval gated on successful biometric confirmation. | VaultImportDialog action row | NEW | new |
| Dialog open/close controller | Owns the open or closed state of the import dialog and handles its close control. | VaultImportDialog header close control, VaultImportDialog panel | NEW | new |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Settings Page | The complete approved page. | — | [View](./artboard-0.png) |
| Page header | Top bar of the Settings page. On the left is a "Back to project" link with an arrow icon. Beside it is the "Settings" page title (h1). | HubSettingsPage | [View](./main-0.png) |
| Agents section | Main content block titled "Agents" (h2). It contains a "Design options" label with a select control and its dropdown chevron icon, followed by a note: "How many designs a Plan of a page, shell or component asks for. Kept on this device." | HubSettingsPage | [View](./main-1.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading text that titles a section. In the page header it reads 'Settings' (h1, 1144x24). In the Agents section it reads 'Agents' (h2, 680x24). | Page header, Agents section | new | — | [View](./shared-0.png) |
| Back link | Navigation link with the text 'Back to project' and a 16x16 icon alongside it. The link box is 112x16 and the text is 96x16. | Page header | new | — | [View](./shared-1.png) |
| Settings row | Row holding the label 'Design options' (104x24) and a control group (240x40) that contains the select field and a 16x16 icon. The row is 680x56. | Agents section | new | — | [View](./shared-2.png) |
| Select field | Dropdown control sized 216x40 with a 16x16 icon in its wrapper. The approved design shows no visible text inside the select. | Settings row | new | — | [View](./shared-3.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Agent design-options store | Holds the device-local design-count setting shown under Agents and keeps it across visits. The Kept on this device note means it is never sent to the server. | Hub settings page Agents section, Design options select | NEW | new |
| Design-count option helper | Builds the selectable design counts and the matching 'N designs' value text, and checks that a chosen count is allowed. | Design options select, Selected design-count value display | NEW | new |
| Set design-count action | Validates a newly chosen design count from the select and writes it to the device-local store. | Design options select change handler | NEW | new |
| Project page context for back link | Supplies the current project so the Back to project link can return to that project's page. | Back to project link | packages/hub/src/utils/browserContext.ts | exists |

Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | ModelPickerDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | ModelPickerDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | ModelPickerDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Model Picker Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Claude provider group | Section listing the Claude provider with its signed-in status (Signed in as Daniel) and the model choices Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5. | ModelPickerDialog | [View](./main-0.png) |
| Codex provider group | Section listing the Codex provider with its signed-in status and the model choices GPT-6.2 Sol and GPT-6.1 Terra. | ModelPickerDialog | [View](./main-1.png) |
| Gemini provider group | Section listing the Gemini provider with its signed-out status, a Sign in to Gemini action, and the model choices Gemini 4 Neon, Gemini 4 Hydrogen and Gemini 4 Carbon. | ModelPickerDialog | [View](./main-2.png) |
| Effort selector | Grouped segmented choice for picking the effort level, with Low, Medium and High options. | ModelPickerDialog | [View](./main-3.png) |
| Dialog footer actions | Footer row with the Cancel button and the Use model confirm button. | ModelPickerDialog | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | The box that wraps one provider's heading, status badge and model options. It is the container around each provider's content in the approved design. | Provider card | new | — | [View](./shared-0.png) |
| Provider card | A card built from the card frame. It holds a provider name heading, that provider's status badge and its model option list, or its sign-in button when signed out. | Claude provider group, Codex provider group, Gemini provider group | new | — | [View](./shared-1.png) |
| Section heading | Text heading showing a provider name (Claude, Codex, Gemini) at the top of its provider card. | Claude provider group, Codex provider group, Gemini provider group | new | — | [View](./shared-2.png) |
| Status badge | Small status text beside a provider heading that reports its account state: Signed in as Daniel, Signed in, or Signed out. | Claude provider group, Codex provider group, Gemini provider group | new | — | [View](./shared-3.png) |
| Model option list | A group of model choice buttons for one provider, shown beneath its heading. Each provider has its own list of model names. | Claude provider group, Codex provider group, Gemini provider group | new | — | [View](./shared-4.png) |
| Model option button | Text button naming one model (for example Fable 5.2, Opus 5.5, GPT-6.2 Sol, Gemini 4 Neon). It is the repeated item inside a model option list. | Claude provider group, Codex provider group, Gemini provider group | new | — | [View](./shared-5.png) |
| Sign-in button | Text button labelled Sign in to Gemini, shown in place of model options while the provider is signed out. | Gemini provider group | new | — | [View](./shared-6.png) |
| Setting row | A label and control pair for a setting. It shows the text label Effort beside its segmented choice. | Effort selector | new | — | [View](./shared-7.png) |
| Segmented choice | A group of equal-width option buttons where one option is chosen. In the approved design it holds Low, Medium and High. | Effort selector | new | — | [View](./shared-8.png) |
| Segmented option button | One text button inside a segmented choice, labelled with an effort level such as Low, Medium or High. | Effort selector | new | — | [View](./shared-9.png) |
| Cancel button | Text button labelled Cancel, the smaller of the two buttons in the dialog footer. | Dialog footer actions | new | — | [View](./shared-10.png) |
| Use model button | Text button labelled Use model, the confirming action in the dialog footer beside Cancel. | Dialog footer actions | new | — | [View](./shared-11.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Model catalog store | Holds the provider groups (Claude, Codex, Gemini) and their models, with each provider's signed-in or signed-out state, for the picker to read. | ModelPickerDialog | NEW | new |
| Provider sign-in action | Starts sign-in for a provider that is signed out, such as Gemini, and refreshes that provider's status when it finishes. | ModelPickerDialog | NEW | new |
| Model selection state | Tracks the highlighted model and chosen effort (Low, Medium, High) and applies the Use model choice to the active model. | ModelPickerDialog | NEW | new |
| Provider grouping helper | Pure helper that groups models under their provider and derives each group's status label from the catalog. | ModelPickerDialog | NEW | new |
| Model label formatter | Pure helper that formats the dialog title and the current model name, such as Model: Claude · Opus 5.5. | ModelPickerDialog | NEW | new |
| Model picker dialog controller | Controls opening and closing the picker, Cancel, and the Use model confirm step, including dismissing without changing the model. | ModelPickerDialog | NEW | new |

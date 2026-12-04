Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubNewReminderDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubNewReminderDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub New Reminder Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Reminder title field | Labeled text input for the reminder title, shown at the top of the form body under the dialog title. Element e243 with its "Reminder" label (e244) and input (e245). | HubNewReminderDialog | [View](./main-0.png) |
| Area selector | "Area" label above a two-option group of Work and Personal buttons, each 208x40, for choosing the reminder's area. Elements e247 through e250. | HubNewReminderDialog | [View](./main-1.png) |
| Date and time fields | "When" heading above a row of two fields: a required Date input (e255, e256) and an optional Time input labeled "Time (optional)" (e258, e259). Elements e251 through e259. | HubNewReminderDialog | [View](./main-2.png) |
| Form actions | Footer row inside the dialog content with a Cancel button (88x40) and an Add reminder button (128x40). Elements e260 through e262. | HubNewReminderDialog | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Text input | Input field, about 40px tall, with its visible label paired to it. Used for the reminder title (424 wide) and for the date and optional time entries (each 208 wide). No other visible styling is specified in the inventory. | Reminder title field, Date and time fields | new | — | [View](./shared-0.png) |
| Area option button | One of two buttons in the Area group, labeled Work and Personal, each about 208x40. Both share the same size and sit in a group. | Area selector | new | — | [View](./shared-1.png) |
| Section heading | Plain heading text, about 16px tall, that names a group of fields: Area above the area options and When above the date and time fields. | Area selector, Date and time fields | new | — | [View](./shared-2.png) |
| Form field list | Vertical list of label and control rows in the dialog body, holding the reminder title, the area options, and the when date and time group. | HubNewReminderDialog | new | — | [View](./shared-3.png) |
| Labeled form row | Repeated row that pairs a field label or section heading with its control, such as the Reminder title input, the Area option group, or the Date and Time inputs. | Reminder title field, Area selector, Date and time fields | new | — | [View](./shared-4.png) |
| Date and time list | Group of two label and input rows, Date and Time (optional), placed within the When section. | Date and time fields | new | — | [View](./shared-5.png) |
| Cancel button | Button labeled Cancel, about 88x40, in the form action row. | Form actions | new | — | [View](./shared-6.png) |
| Add reminder button | Button labeled Add reminder, about 128x40, in the form action row. | Form actions | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Personal workspace client store | Reactive client for the personal workspace endpoint. Exposes the create-reminder request and persists the selected Work/Personal area scope. | HubNewReminderDialog | packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts | changes |
| Personal workspace endpoint | HTTP endpoint that receives new reminder requests for the signed-in personal workspace. | Personal workspace client store | packages/hub/src/routes/api/hub-personal/+server.ts | changes |
| Personal API handlers | Validates reminder create payloads (title, area, date, optional time) and returns the created reminder or a validation error. | Personal workspace endpoint | packages/hub/src/routes/api/hub-personal/personalApiHandlers.ts | changes |
| Reminder form validation helper | Pure helper that checks the required title, area and date, validates the optional time, and combines date and time into a due value. | New reminder dialog controller | NEW | new |
| New reminder dialog controller | Owns dialog open/close, the draft state for title, area, date and time, submit pending state, cancel reset, and the create-reminder action. | HubNewReminderDialog | NEW | new |

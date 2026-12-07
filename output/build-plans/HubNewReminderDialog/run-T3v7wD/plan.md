Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubNewReminderDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubNewReminderDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubNewReminderDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | HubNewReminderDialog | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-3.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub New Reminder Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Date and time | Two labeled fields side by side in one row: 'Date' with an input and an icon, and 'Time' with an input and an icon. Neither input shows visible text (e162–e174). | HubNewReminderDialog | [View](./main-1.png) |
| Repeat | Labeled repeat selector: the 'Repeat' label with a combobox button that shows the visible text 'Once' and an icon (e177–e181). | HubNewReminderDialog | [View](./main-2.png) |
| Notes | Labeled notes area: the 'Notes' label above a textarea whose visible text is 'Include the planning summary from the shared folder.' (e183–e185). | HubNewReminderDialog | [View](./main-3.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| LabeledFormRow | Form field row with a visible label above its control, grouping the label text and the entry control as one field. | HubNewReminderDialog, Date and time, Repeat, Notes | reuse | LabeledFormRow | [View](./shared-0.png) |
| TextInput | Single-line text entry field for the reminder title and the date and time values. (Size variant: 197x24) | LabeledFormRow, Date and time | reuse | TextInput | [View](./shared-1.png) |
| SelectFieldButton | Combobox-style field button that shows the current repeat option with a dropdown chevron. | Repeat | reuse | SelectFieldButton | [View](./shared-2.png) |
| AnswerTextarea | Multi-line text area for free-form reminder notes, adapted from the answer text area so it can serve a general notes field. | Notes | adapt | AnswerTextarea | [View](./shared-3.png) |
| TextButton | Text-only secondary button that dismisses the dialog without saving, used for the Cancel action. Also covers "Add reminder". (Size variant: 126x45) (Style variant: Add reminder [bg:rgb(110, 97, 47);fg:rgb(255, 255, 255);border:rgb(110, 97, 47)]) | HubNewReminderDialog | reuse | TextButton | [View](./shared-4.png) |
| HubNewReminderDialog button | The button inside HubNewReminderDialog, reading "Close". | HubNewReminderDialog | reuse | IconOnlyCloseButton | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| reminderDraftStore | Holds the in-progress new reminder values (title, date, time, repeat choice, notes), applies user edits to them, clears them when the dialog is cancelled or reopened, and tracks whether a save is in progress and any save error. | HubNewReminderDialog | NEW | new |
| reminderFormValidation | Checks the draft before submission (title present, date and time complete and valid) and returns field-level errors keyed by field name so the dialog can show them. | HubNewReminderDialog | NEW | new |
| reminderRepeatOptions | Defines the selectable repeat choices for a reminder, with a one-time option as the default, and maps the chosen option to the recurrence value sent on submit. | HubNewReminderDialog | NEW | new |
| reminderDateTimeHelper | Combines the separate date and time entries into one scheduled datetime value and reports when either part is missing or cannot be parsed. | HubNewReminderDialog | NEW | new |
| remindersApiClient | Sends a validated new reminder to the backend and returns either the saved reminder or a normalized error the dialog can display. | HubNewReminderDialog | NEW | new |
| newReminderDialogController | Coordinates the dialog actions: opening and closing it, cancelling and discarding the draft, running validation on submit, calling the reminders API, closing after a successful save, and keeping the dialog open with the error on failure. | HubNewReminderDialog | NEW | new |

Sizes and themes
| Size | Theme | Artboard | Viewport | Page picture |
| --- | --- | --- | --- | --- |
| desktop | light | designs/hub-new-reminder-dialog-redraw/Desktop.html | 1440x900 | [View](./artboard-0.png) |
| desktop | dark | designs/hub-new-reminder-dialog-redraw/Desktop.html | 1440x900 | [View](./artboard-0.dark.png) |
| tablet | light | designs/hub-new-reminder-dialog-redraw/Tablet.html | 834x1194 | [View](./artboard-1.png) |
| tablet | dark | designs/hub-new-reminder-dialog-redraw/Tablet.html | 834x1194 | [View](./artboard-1.dark.png) |
| phone | light | designs/hub-new-reminder-dialog-redraw/Phone.html | 390x844 | [View](./artboard-2.png) |
| phone | dark | designs/hub-new-reminder-dialog-redraw/Phone.html | 390x844 | [View](./artboard-2.dark.png) |

Part pictures by size and theme
| Part | desktop light | desktop dark | tablet light | tablet dark | phone light | phone dark |
| --- | --- | --- | --- | --- | --- | --- |
| HubNewReminderDialog | [View](./artboard-0.png) | [View](./artboard-0.dark.png) | [View](./artboard-1.png) | [View](./artboard-1.dark.png) | [View](./artboard-2.png) | [View](./artboard-2.dark.png) |
| Date and time | [View](./main-1.png) | [View](./main-1.dark.png) | [View](./main-0.tablet.png) | [View](./main-0.tablet.dark.png) | [View](./main-0.phone.png) | [View](./main-0.phone.dark.png) |
| Repeat | [View](./main-2.png) | [View](./main-2.dark.png) | [View](./main-1.tablet.png) | [View](./main-1.tablet.dark.png) | [View](./main-1.phone.png) | [View](./main-1.phone.dark.png) |
| Notes | [View](./main-3.png) | [View](./main-3.dark.png) | [View](./main-2.tablet.png) | [View](./main-2.tablet.dark.png) | [View](./main-2.phone.png) | [View](./main-2.phone.dark.png) |
| LabeledFormRow | [View](./shared-0.png) | [View](./shared-0.dark.png) | — | — | — | — |
| TextInput | [View](./shared-1.png) | [View](./shared-1.dark.png) | — | — | — | — |
| SelectFieldButton | [View](./shared-2.png) | [View](./shared-2.dark.png) | — | — | — | — |
| AnswerTextarea | [View](./shared-3.png) | [View](./shared-3.dark.png) | — | — | — | — |
| TextButton | [View](./shared-4.png) | [View](./shared-4.dark.png) | — | — | — | — |
| HubNewReminderDialog button | [View](./shared-5.png) | [View](./shared-5.dark.png) | — | — | — | — |
| Sidebar | [View](./layout-0.png) | [View](./layout-0.dark.png) | — | — | — | — |
| Dialog frame | [View](./layout-1.png) | [View](./layout-1.dark.png) | — | — | — | — |
| Page header | [View](./layout-2.png) | [View](./layout-2.dark.png) | — | — | — | — |
| Phone tab bar | — | — | — | — | [View](./layout-3.png) | [View](./layout-3.dark.png) |

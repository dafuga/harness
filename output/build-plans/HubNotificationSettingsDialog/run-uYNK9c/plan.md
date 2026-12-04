Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubNotificationSettingsDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubNotificationSettingsDialog | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |
| Page header | PageHeader | Shared header strip with title and actions. | HubNotificationSettingsDialog | reuse | packages/hub/src/components/shared-primitives/PageHeader.svelte | [View](./layout-2.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Notification Settings Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Intro description | Explanatory paragraph at the top of the dialog body (e198) stating that one notification covers every open decision, is sent when a new one appears, and repeats every 15 minutes while any stays open. | HubNotificationSettingsDialog | [View](./main-0.png) |
| Quiet hours | Quiet hours group (e199). Contains the labeled checkbox toggle 'Quiet hours (Lisbon time)' (e200, e201) and the From/Until time window (e204). Uses the quiet hours draft and save controller for its draft state. | HubNotificationSettingsDialog | [View](./main-1.png) |
| Quiet hours time field | Reusable time-entry control used twice in the quiet hours window: the From field (e205, showing 22:00) and the Until field (e212, showing 07:00). Each shows a required-marked label, a formatted time value, and a trailing chevron icon. | HubNotificationSettingsDialog | [View](./main-2.png) |
| Last delivery status | Status line (e219, role status) below the quiet hours window showing the outcome of the most recent delivery. Wording comes from the delivery status wording helper. | HubNotificationSettingsDialog | [View](./main-3.png) |
| Turn off on this device action | Text-style action button (e225) with a trailing icon, placed in the dialog footer. Turns browser notifications off for this device only and keeps the device's push subscription in step. | HubNotificationSettingsDialog | [View](./main-4.png) |
| Save action | Primary Save button (e232) in the dialog footer, next to the turn-off action. Saves the quiet-hours window from the draft. | HubNotificationSettingsDialog | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Generic bordered or filled box that wraps grouped content. Visible as the 464-wide box around the quiet hours settings and the 464-wide delivery status box. | Quiet hours card, Delivery status card | new | — | [View](./shared-0.png) |
| Quiet hours card | Card built from the card frame (464x128 box). Holds the quiet hours settings list, which contains the toggle row and the time range row. | Quiet hours | new | — | [View](./shared-1.png) |
| Delivery status card | Card built from the card frame (464x64 box with role status). Shows a leading 16x16 icon and the last delivery status text line. | Last delivery status | new | — | [View](./shared-2.png) |
| Quiet hours settings list | List of label and control rows inside the quiet hours card: a checkbox toggle row followed by a time range row. | Quiet hours card | new | — | [View](./shared-3.png) |
| Settings row | Repeated label and control row in the quiet hours settings list. The toggle row shows the 'Quiet hours (Lisbon time)' label with a checkbox. The time range row shows the From and Until label value pairs. | Quiet hours settings list | new | — | [View](./shared-4.png) |
| Quiet hours toggle | Checkbox-role control (16x16 box with check icon) placed beside the 'Quiet hours (Lisbon time)' text label. | Quiet hours | new | — | [View](./shared-5.png) |
| Label value pair | Field label followed by its value box. Shows 'From' or 'Until' with a required asterisk, then the time value box (208x64 unit). | Quiet hours time field, Quiet hours | new | — | [View](./shared-6.png) |
| Time input | Box (208x40) showing a time value, 22:00 for From and 07:00 for Until, with a trailing 16x16 icon. Shown as a plain box with no textbox role in the primary design. | Quiet hours time field, Label value pair | new | — | [View](./shared-7.png) |
| Turn off button | Text button (200x40) reading 'Turn off on this device' with a 16x16 icon. It is not icon-only. | Turn off on this device action | new | — | [View](./shared-8.png) |
| Save button | Text button (64x40) reading 'Save'. | Save action | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Notification settings API | Reads the owner's notification settings and saves the quiet-hours window from the dialog. | Quiet hours draft and save controller | packages/hub/src/routes/api/push/+server.ts | exists |
| Browser push subscription API | Saves or removes this browser's push subscription so turning notifications off on this device takes effect. | Turn off on this device action | packages/hub/src/routes/api/push/subscription/+server.ts | exists |
| Browser notification toggle action | Turns browser notifications off for this device and keeps the Hub's subscription in step. | Turn off on this device action | packages/hub/src/lib/networking-security/hubPush.ts | exists |
| Delivery status wording helper | Provides the wording for the last delivery status line shown in the dialog. | Last delivery status line | packages/hub/src/components/projects-sessions/hubHomeNotificationText.ts | exists |
| Quiet hours time helper | Validates and formats the quiet-hours start and end times in Lisbon time. | Quiet hours draft and save controller | NEW | new |
| Quiet hours draft and save controller | Holds the draft quiet-hours window, tracks saving state, and sends it to the settings API from the Save action. | Quiet hours section, Save action | NEW | new |

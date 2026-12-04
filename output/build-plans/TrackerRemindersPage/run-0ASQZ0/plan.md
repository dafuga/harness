Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | TrackerRemindersPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | TrackerRemindersPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Tracker Reminders Page | The complete approved page. | — | [View](./artboard-0.png) |
| Overdue section | Section headed "Overdue" listing past-due reminders under their source name. Contains a Harbour Mobile group with "Renew Apple developer certificate" (Overdue by 2 days) and a second item "Pay council tax instalment" (Overdue by 3 days, Deadline 30 Nov). | TrackerRemindersPage | [View](./main-0.png) |
| Today section | Section headed "Today" listing reminders due today. Contains a Northwind Billing group with "Send October usage report to finance" (Today, 17:30, Repeats monthly) and "Check status page at status.northwind.dev" (Today, 09:00). Below the group is a standalone "Book dentist check-up" reminder (Today, 12:00). | TrackerRemindersPage | [View](./main-1.png) |
| Upcoming section | Section headed "Upcoming" listing future reminders. Contains a Payroll Export group with "Review reconciliation sheet" (Tomorrow, 10:00, Deadline 5 Dec). Below the group is a standalone "Renew domain for harbourapp.io" reminder (Mon 7 Dec, 09:00, Repeats yearly). | TrackerRemindersPage | [View](./main-2.png) |
| Reminder row | Repeated reminder item used in each section. Shows the reminder title as a button-style link with a trailing icon, a line of due-state text such as overdue-by, deadline, scheduled time or repeat wording, and the Done and Snooze buttons aligned to the right. Appears seven times on the page. | TrackerRemindersPage | [View](./main-3.png) |
| Done and snooze buttons | Reusable pair of compact action buttons on each reminder row. "Done" (80x32) and "Snooze" (96x32) each show a text label with a 16x16 icon and carry an accessible label that names the reminder they act on. | TrackerRemindersPage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Heading element (h2) that titles a page section. Visible as the text Overdue, Today, and Upcoming, each about 528x24. | Overdue section, Today section, Upcoming section | new | — | [View](./shared-0.png) |
| Group heading | Heading element (h3) that names a group of reminders by its source. Visible as the text Harbour Mobile, Northwind Billing, and Payroll Export, each about 528x16. The small 8x8 icon beside the text is decorative and not part of the component. | Overdue section, Today section, Upcoming section | new | — | [View](./shared-1.png) |
| Reminder list | Container that holds reminder items for one group, with an optional group heading above them. The Overdue section has one list with a heading (Harbour Mobile) and one without. The Today and Upcoming sections each have a list with a heading. | Overdue section, Today section, Upcoming section | new | — | [View](./shared-2.png) |
| Reminder item | Repeated reminder row, about 528x72. Holds a task title button, the due or repeat text, and the Done and Snooze buttons. Appears once in Overdue (two rows), three times in Today, and twice in Upcoming, with the status-page entry showing plain text instead of a title button. | Overdue section, Today section, Upcoming section | new | — | [View](./shared-3.png) |
| Task title button | Button whose label is the reminder's task title, such as Renew Apple developer certificate or Pay council tax instalment. It has a 16x16 icon beside the text. About 208 to 296px wide and 24px tall. | Reminder item | new | — | [View](./shared-4.png) |
| Due time button | Button whose label is a due time, shown as Today, 09:00. It has no icon and is about 104x24. | Reminder item | new | — | [View](./shared-5.png) |
| Done button | Button labeled Done with a 16x16 icon, about 80x32. Its accessible label is Done followed by the reminder title. | Done and snooze buttons | new | — | [View](./shared-6.png) |
| Snooze button | Button labeled Snooze with a 16x16 icon, about 96x32. Its accessible label is Snooze followed by the reminder title. | Done and snooze buttons | new | — | [View](./shared-7.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Reminders page controller | Owns the reminders page load: starts the read when the page opens, tracks loading, empty and error states, and passes grouped sections to the page. | TrackerRemindersPage | NEW | new |
| Reminders store | Holds the last complete reminder list and applies done and snooze results so a reminder leaves its section without a full reload. | Overdue section, Today section, Upcoming section | NEW | new |
| Reminders API client | Reads the signed-in account's reminders from the reminders endpoint and validates each record before it reaches the store. | Reminders page controller | NEW | new |
| Reminder done and snooze actions | Sends a done or snooze change for one reminder and reports success or failure back to that reminder's row. | Done control on each reminder, Snooze control on each reminder | NEW | new |
| Reminder grouping helper | Splits reminders into Overdue, Today and Upcoming relative to the current date, sorts each group by deadline, and groups items under their source name. | Overdue section, Today section, Upcoming section | NEW | new |
| Reminder due-text helper | Formats the overdue-by, deadline, scheduled-time and repeat wording shown on each reminder row from its due date and recurrence. | Reminder row meta | NEW | new |
| Page-scoped services context | Provides the reminders API service through the existing page-scoped Svelte context so the reminders page retrieves it the same way as other page services. | Reminders page controller | packages/hub/src/utils/development-tooling/browserContext.ts | changes |

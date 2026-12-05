Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubRemindersPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | HubRemindersPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Reminders Page | The complete approved page. | — | [View](./artboard-0.png) |
| Top bar | Page header strip with the Reminders title on the left and a row of four attention chips: laptop overload, 3 need you, 2 reminders due, and 1 login needed. Each chip has a small icon. | HubRemindersPage | [View](./main-0.png) |
| Summary and new reminder bar | Single row with the summary line '11 in the next 14 days · 2 due now' and the New reminder button, which sits in the same row. | HubRemindersPage | [View](./main-1.png) |
| Work reminder group | Group section with a Work label and total count '7 · 2 due now', followed by seven stacked reminder rows: Run the weekly approvals, Check the Birch payment balance, Renew the Cedar test build, Review the Delta store listing, Send the Atlas invoice, Rotate the Birch signing key, and Plan the Cedar January release. | HubRemindersPage | [View](./main-2.png) |
| Personal reminder group | Group section with a Personal label and count 4, followed by four stacked reminder rows: Call the garage about the service, Pay the home insurance, Book the dentist, and Order a birthday present. | HubRemindersPage | [View](./main-3.png) |
| Reminder row | Reusable row control. Left side has a title and a meta line with a due label (such as Due now, Today 18:00, Tomorrow, or a weekday date) plus a tag or owner label. Right side has two small icon actions. The title is clickable. | HubRemindersPage | [View](./main-4.png) |
| Ordering note | Helper paragraph below the groups that explains the order (due items first, then by time), that a title opens the detail dialog, and that New reminder opens the Chief of Staff chat. | HubRemindersPage | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Status chip | Small labelled element, 32px tall, holding a leading icon or dot and a short text label. Four appear in the top bar: 'Laptop overloaded' (160px wide, with a 16px icon), '3 need you' (112px wide, with an 8px dot), '2 reminders due' (144px wide, with a 16px icon) and '1 login needed' (136px wide, with a 16px icon). | Top bar | new | — | [View](./shared-0.png) |
| Group heading | Heading element of a reminder group holding a bold group name and a plain count text. The Work group shows bold 'Work' with '7 · 2 due now'; the Personal group shows bold 'Personal' with '4'. | Work reminder group, Personal reminder group | new | — | [View](./shared-1.png) |
| Reminder list | The set of reminder item entries that follows the group heading inside a reminder group, all sharing the group's 568px width. The Work group holds seven entries and the Personal group holds four. | Work reminder group, Personal reminder group | new | — | [View](./shared-2.png) |
| Reminder item | A single reminder entry, 568px wide and 64px tall. Shows a title text (for example 'Run the weekly approvals'), a meta text line with a timing label (such as 'Due now' or 'Today 18:00') and a second label (such as 'Atlas · Weekly' or 'Car'), plus two icon action buttons. | Reminder list | new | — | [View](./shared-3.png) |
| Icon action button | Square icon-only action, 32px by 32px, showing a 16px icon with no text label. Each reminder item contains two of these, each as a separate action. | Reminder item | new | — | [View](./shared-4.png) |
| New reminder button | Labelled button, 136px by 40px, reading 'New reminder'. It sits in the summary and new reminder bar next to the summary text '11 in the next 14 days · 2 due now'. Per the ordering note, it opens the Chief of Staff chat. | Summary and new reminder bar | new | — | [View](./shared-5.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Reminders store / API | Loads the signed-in account's reminders from the hub and holds them in a reactive store that refreshes after each change. | HubRemindersPage, Work reminder section, Personal reminder section | NEW | new |
| Reminder grouping and ordering helper | Splits reminders into Work and Personal groups, orders each group with due-now items first and then by time, and computes each group's total and due-now counts. | HubRemindersPage, Work reminder section, Personal reminder section | NEW | new |
| Due-time and summary formatting helper | Turns each reminder's due time into labels such as Due now, Today, Tomorrow, or a weekday and date, and builds the page summary line for the next 14 days and the due-now count. | HubRemindersPage, Reminder row, Reminder summary line | NEW | new |
| Mark done and snooze action | Marks a reminder done or snoozes it to a chosen time, then sends the change through the reminders API and updates the store. | Reminder row, Reminder detail dialog | NEW | new |
| Reminder detail dialog controller | Opens and closes the reminder detail dialog for a clicked title, holds the edited full text and snooze-until value, and passes them to the done and snooze action. | Reminder row, Reminder detail dialog | NEW | new |
| New reminder chat handoff action | Opens the Chief of Staff chat with a prefilled reminder request when the New reminder button is pressed. | HubRemindersPage, New reminder button | NEW | new |
| Attention status source | Reads the shared Hub Home reading to supply the header attention counts for laptop overload, items needing you, reminders due, and logins needed. | HubRemindersPage, Header attention chips | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | exists |

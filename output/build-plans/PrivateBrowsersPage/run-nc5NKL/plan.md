Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | PrivateBrowsersPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Phone tab bar | PhoneTabBar | Shared bottom navigation tab bar for phone screens. | PrivateBrowsersPage | reuse | packages/hub/src/components/shared-primitives/PhoneTabBar.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Private Browsers Page | The complete approved page. | — | [View](./artboard-0.png) |
| Running browsers | Page section listing the private browser sessions that are currently running, shown as three session rows. Each row shows the session's site or title, the host Mac name, the task label, a live status badge, the start time, and an Open viewer button. The page title is part of the page header and is not included here. | PrivateBrowsersPage | [View](./main-0.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| SessionCard | Full-width card row for one running browser session, showing the site and device, the task, a live status badge, the start time, and an Open viewer button. | Running browsers | reuse | SessionCard | [View](./shared-1.png) |
| LabelValuePair | Small label stacked above its value, used for the Task and Started details inside a session card. | SessionCard | reuse | LabelValuePair | [View](./shared-2.png) |
| StatusBadge | Compact status indicator with a small dot and the text 'live' for a running session. | SessionCard | reuse | StatusBadge | [View](./shared-3.png) |
| LabeledIconButton | Labeled action button 'Open viewer' with a trailing icon. | SessionCard, Running browsers | reuse | LabeledIconButton | [View](./shared-4.png) |
| DetailRow | Repeated row with a small leading icon and one line of text, used for the session's settings link and the host machine name. | SessionCard | reuse | DetailRow | [View](./shared-5.png) |
| CardFrame | Card surface that frames one running browser session entry. | SessionCard | reuse | CardFrame | [View](./shared-6.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| privateBrowsersApi | API client that fetches the private browser sessions currently running, with each session's source site, host Mac, task, status and start time. | runningBrowsersStore | NEW | new |
| runningBrowsersStore | Store that loads and holds the running private browser sessions for the page and provides the running count shown in the page summary line. | PrivateBrowsersPage | NEW | new |
| sessionDisplayMapper | Helper that converts each raw session record into display values: source site address and title, host Mac name, task text, status, and start time in local time. | runningBrowsersStore | NEW | new |
| openSessionViewerAction | Action that opens the live viewer for the running session the user chooses from the list. | Running browsers section | NEW | new |

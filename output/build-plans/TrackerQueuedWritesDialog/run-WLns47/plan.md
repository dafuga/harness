Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | TrackerQueuedWritesDialog | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Tracker Queued Writes Dialog | The complete approved page. | — | [View](./artboard-0.png) |
| Your writes list | Section headed "Your writes" containing a list of four queued Tracker writes. Each row shows a quoted description of the target change, a status pill, and a Review and discard button on the pending and conflict rows only. The conflict row also shows due-date wording. | TrackerQueuedWritesDialog | [View](./main-0.png) |
| Status pill | Reusable status label shown on each queued write row, with the values Pending, Acknowledged, Conflict, and Rejected. | TrackerQueuedWritesDialog | [View](./main-1.png) |
| Review and discard button | Reusable button on pending and conflict write rows that opens the discard confirmation for that write. | TrackerQueuedWritesDialog | [View](./main-2.png) |
| Discard confirmation panel | Side-panel content asking "Discard it? It will not reach the Tracker." with a Confirm discard button and a Keep it button beneath it. | TrackerQueuedWritesDialog | [View](./main-3.png) |
| Confirm discard button | Destructive action button in the discard confirmation panel that confirms discarding the selected write. | TrackerQueuedWritesDialog | [View](./main-4.png) |
| Keep it button | Secondary button in the discard confirmation panel that cancels the discard and keeps the write. | TrackerQueuedWritesDialog | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Card frame | Box that wraps and groups content apart from the surrounding panel. In the approved design it is the 384x120 container that holds the discard prompt sentence and the two action buttons. | Discard prompt card | new | — | [View](./shared-0.png) |
| Discard prompt card | The 384x120 card inside the discard confirmation panel. It shows the sentence 'Discard it? It will not reach the Tracker.' above a group of two action buttons, Confirm discard and Keep it. | Discard confirmation panel | new | — | [View](./shared-1.png) |
| Section heading | Heading text 'Your writes' at 664x24 that titles the queued writes list. | Your writes list | new | — | [View](./shared-2.png) |
| Write queue list | Unordered list of four queued writes, 664x232, placed under the section heading. | Your writes list | new | — | [View](./shared-3.png) |
| Write queue row | One repeated list item for a queued write. It shows the write description (for example 'Move 'Renew car insurance' to Done'), a status badge, and a review action when that write needs one. Rows are 664 wide and vary in height from 56 to 72. | Write queue list | new | — | [View](./shared-4.png) |
| Status badge | Small text tag that shows a queued write's state: Pending, Acknowledged, Conflict, or Rejected. Sized 72 to 112 wide and 24 tall. | Write queue row | new | — | [View](./shared-5.png) |
| Row review action | Button labeled 'Review and discard' at 144x32. It appears only on the Pending and Conflict rows. | Write queue row | new | — | [View](./shared-6.png) |
| Confirm action button | Button labeled 'Confirm discard' at 136x40 in the discard prompt's action group. | Discard prompt card | new | — | [View](./shared-7.png) |
| Keep action button | Button labeled 'Keep it' at 80x40, placed beside the Confirm discard button in the discard prompt's action group. | Discard prompt card | new | — | [View](./shared-8.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Queued writes API client | Fetches the owner's queued Tracker writes and sends discard requests for a single write. | Your writes list, Review and discard buttons, Confirm discard button | NEW | new |
| Queued writes store | Holds the current list of queued writes, loading and error state, and the last complete list, and replaces an item when its status changes. | Your writes list, Pending, acknowledged, conflict and rejected status pills | NEW | new |
| Write status and text helper | Pure formatting for each write's status label, its quoted target description, and due-date wording. | Your writes list, Discard confirmation panel | NEW | new |
| Discard write action | Runs the confirmed discard for the selected write, then removes it from the store or reports a failure. | Confirm discard button | NEW | new |
| Discard confirmation controller | Tracks which write is awaiting discard, opens and closes the confirmation panel, and keeps the write when the user chooses to keep it. | Review and discard buttons, Discard confirmation panel, Keep it button | NEW | new |

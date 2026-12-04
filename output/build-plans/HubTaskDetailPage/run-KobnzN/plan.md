Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | HubTaskDetailPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |
| Dialog frame | DialogFrame | Shared modal dialog or sheet frame with a dialog-body slot. | HubTaskDetailPage | reuse | packages/hub/src/components/shared-primitives/DialogFrame.svelte | [View](./layout-1.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Hub Task Detail Page | The complete approved page. | — | [View](./artboard-0.png) |
| Task header | Top bar of the task: a status line reading "Delta · started 14:05" with a "Needs you" badge, the h1 title "Ship the Delta importer", and a 16x16 icon at the trailing edge. | HubTaskDetailPage | [View](./main-0.png) |
| Open ask card | The highlighted question card at the top of the body. It shows the asked-by line "Asked by a subsession · Check the importer on staging · waiting 12 min", the question "14 rows on staging have no customer. Skip them or stop the import?", the group of answer options, and the note below the card: "Your answer goes to the subsession that asked. The task keeps its place in Needs you until every question is answered." | HubTaskDetailPage | [View](./main-1.png) |
| Ask option | Reusable answer-option control shown inside the open ask card, appearing three times. Each option has a bold label and a short description. The options are "Skip the 14 rows" (description: "Import the other 2,386 and list the skipped rows.", with a "Recommended" tag), "Stop the import" (description: "Nothing is imported until the rows are fixed."), and "Other..." (description: "Write your own answer."). | HubTaskDetailPage | [View](./main-2.png) |
| Status badge | Reusable pill label showing a task or subsession status. It appears in five places with the values "Needs you" (task header), "Needs you", "Running", "Queued", and "Done" (subsession rows). | HubTaskDetailPage | [View](./main-3.png) |
| Subsessions list | Section heading "Subsessions · 4 · 1 needs you, 1 running, 1 queued, 1 done" followed by four stacked subsession rows. Each row shows a title, a small meta line, and a status badge. Rows: "Check the importer on staging" ("Asked 12 min ago · Studio Mac", Needs you), "Map the old customer fields" ("Started 14:31 · Studio Mac", Running), "Review the importer code" ("Starts after the mapping", Queued), and "Write the importer tests" ("Finished 14:20 · Laptop", Done). | HubTaskDetailPage | [View](./main-4.png) |
| History list | Section heading "History" followed by a stacked list of six timestamped entries, each pairing a time with an event sentence: 14:05 "You asked for this task in chat"; 14:07 "The session started 4 subsessions"; 14:39 "Check the importer on staging asked a question". | HubTaskDetailPage | [View](./main-5.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Status chip | Small label box holding one status word: Needs you (80x24 in the header and 80x24 in the first subsession row), Running (72x24), Queued (64x24), or Done (48x24). | Task header, Subsession row | new | — | [View](./shared-0.png) |
| Recommended tag | Small 96x16 label reading Recommended, shown on the first answer choice (Skip the 14 rows). | Answer choice button | new | — | [View](./shared-1.png) |
| Section heading | Heading text at 488x16 that names a content group: Subsessions · 4 · 1 needs you, 1 running, 1 queued, 1 done, and History. | Subsessions list, History list | new | — | [View](./shared-2.png) |
| Card frame | Bordered or filled box at 488x264 that encloses the question's content area. | Question card | new | — | [View](./shared-3.png) |
| Question card | Specific card at 488x264 framed around the asked-by caption (Asked by a subsession · Check the importer on staging · waiting 12 min), the question text (14 rows on staging have no customer...), and the answer choices. | Open ask card | new | — | [View](./shared-4.png) |
| Answer choice button | Clickable option box showing a bold option title and a description line. Three instances: Skip the 14 rows (232x104, with Recommended tag), Stop the import (232x104), and Other... (232x64, Write your own answer.). | Ask option | new | — | [View](./shared-5.png) |
| Row list | Container of repeated rows, shown twice: the subsessions block (488x232) holding four subsession rows, and the history block (488x56) holding timestamped entries. | Subsessions list, History list | new | — | [View](./shared-6.png) |
| Subsession row | One repeated subsession entry at 488x56 showing a title (for example Check the importer on staging), a small caption with time and machine (for example Asked 12 min ago · Studio Mac), and a status chip. | Subsessions list | new | — | [View](./shared-7.png) |
| History entry row | One repeated history entry showing a timestamp and an event sentence. Three instances: 14:05, 14:07, and 14:39. | History list | new | — | [View](./shared-8.png) |
| Label value pair | A timestamp label (40x16, for example 14:05) paired with the event text value (448x16, for example You asked for this task in chat). | History entry row | new | — | [View](./shared-9.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Task detail data source | Provides the reactive task snapshot (task, subsessions, open asks, history) and its live updates to the page, sharing one reading and snapshot cache. | HubTaskDetailPage | packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts | changes |
| Task detail API client | Calls the signed-in task detail read and the endpoint that submits an answer to an open ask. | Task detail data source, Ask answer controller | NEW | new |
| Ask answer controller | Holds the selected option, custom answer text, pending and error state for each open ask, and submits the chosen answer. | HubTaskDetailPage ask card | NEW | new |
| Ask navigation | Takes a clicked ask to its subsession chat, or to the needs-you list when the ask is no longer open. | HubTaskDetailPage ask card, HubTaskDetailPage subsession rows | packages/hub/src/components/projects-sessions/followNeedsLink.svelte.ts | exists |
| Subsession status grouping helper | Groups subsessions by status, produces the per-status counts for the summary, and derives whether the task still needs the user. | HubTaskDetailPage subsession list | NEW | new |
| Task time and history formatter | Orders history entries and formats start times, relative ages, waiting durations, and device labels for display. | HubTaskDetailPage header, HubTaskDetailPage ask card, HubTaskDetailPage subsession rows, HubTaskDetailPage history | NEW | new |

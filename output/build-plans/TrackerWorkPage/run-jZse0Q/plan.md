Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | TrackerWorkPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Tracker Work Page | The complete approved page. | — | [View](./artboard-0.png) |
| Plans | Top section under the page heading with a Plans title and a row of status filter buttons (All, Draft, Waiting for approval, Approved, In progress, Done), each showing a count. Below it is a list of plan cards. Each card shows the plan name, a status chip, the project and last-updated time, a step progress bar with an X/Y count, a short list of steps, and a Show steps control, and some cards show a start time. | TrackerWorkPage | [View](./main-0.png) |
| Scheduled | Section titled Scheduled that groups upcoming scheduled tasks under day headings (Today, Tomorrow, and a dated heading such as Mon 7 Dec). Each task is a tappable row showing its time, task name, target computer and a Repeats indicator. | TrackerWorkPage | [View](./main-1.png) |
| Work in progress | Section titled Work in progress with a count badge and a Soonest to finish first sort hint. It lists in-progress work items, each showing a title, project, agent model, and a remaining-time estimate such as 42 min. | TrackerWorkPage | [View](./main-2.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Bold heading text at the top of a page section, showing the section title such as Plans, Scheduled or Work in progress. | Plans, Scheduled, Work in progress | new | — | [View](./shared-0.png) |
| Card frame | Bordered box with a filled background that wraps the content of a single plan article, holding its title, status, meta line, progress and steps. | Plan card | new | — | [View](./shared-1.png) |
| Plan card | Card showing one plan: a title button, a status badge, a meta line with a project tag and an updated time, a progress bar with a done count, a list of plan steps and an expand steps button. | Plans | new | — | [View](./shared-2.png) |
| Status badge | Small labelled pill that shows a plan state such as Waiting for approval or Approved. | Plan card | new | — | [View](./shared-3.png) |
| Status filter button | Filter button labelled with a status name (All, Draft, Waiting for approval, Approved, In progress, Done) and a trailing count number; the active filter is set apart from the others. | Plans | new | — | [View](./shared-4.png) |
| Progress bar | Thin track with a fill element showing how many plan steps are done; the done count text beside it is separate text and not part of the component. | Plan card | new | — | [View](./shared-5.png) |
| Step list | Unordered list of the plan's step names shown inside a plan card. | Plan card | new | — | [View](./shared-6.png) |
| Step list row | One repeated step entry in the step list, showing the step name with a trailing icon. | Step list | new | — | [View](./shared-7.png) |
| Expand steps button | Text button labelled Show 6 steps with a trailing chevron icon that reveals the remaining steps of a plan card. | Plan card | new | — | [View](./shared-8.png) |
| Tag chip | Small pill with a leading icon and a short label, used for project names, device names, models, start times and the Repeats marker. | Plan card, Work list row, Schedule item button | new | — | [View](./shared-9.png) |
| Count badge | Small numeric badge beside the Work in progress heading showing how many items are in progress. | Work in progress | new | — | [View](./shared-10.png) |
| Day heading | Smaller heading above each group of scheduled items, showing a day label such as Today, Tomorrow or Mon 7 Dec. | Scheduled | new | — | [View](./shared-11.png) |
| Schedule item button | Bordered button that represents one scheduled task, showing its start time, its title, a device tag chip and a Repeats chip, with a trailing chevron icon. | Scheduled | new | — | [View](./shared-12.png) |
| Work list | Container listing the work items in progress as stacked entries. | Work in progress | new | — | [View](./shared-13.png) |
| Work list row | One repeated work entry showing a work title, tag chips for project, device and model, and a duration chip such as 42 min. | Work list | new | — | [View](./shared-14.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Plans store / API | Loads the project's plans with their steps, status and last update, and exposes them to the Plans section. | Plans section, Plan list status filters, Plan detail side panel | packages/hub/src/utils/networking-security/hubPlans.ts | changes |
| Approval status reader | Reads approval records and selects the latest approval for each plan so cards show Waiting for approval or Approved. | Plans section, Plan cards status chips | packages/hub/src/utils/networking-security/hub-catalog/hubApproval.ts | exists |
| Plan status filter helper | Filters plans by status and computes the count shown on each status filter chip. | Plans section filter bar | NEW | new |
| Plan detail panel controller | Opens and closes the plan detail side panel and toggles the expanded step list on a plan card. | Plan detail side panel, Show steps control | NEW | new |
| Approve and start action | Submits approval for a plan and starts its work, then refreshes the plan and work lists. | Approve and start buttons | NEW | new |
| Scheduled tasks store / API | Fetches scheduled tasks with their time, target computer and repeat rule for the Scheduled section. | Scheduled section | NEW | new |
| Scheduled day-grouping helper | Groups scheduled tasks under Today, Tomorrow and dated day headings in time order. | Scheduled section | NEW | new |
| Work in progress store and sort helper | Loads in-progress work items and orders them soonest to finish first for the Work in progress section. | Work in progress section | NEW | new |

Layout components
| Part | ID | What it does | Used by | Decision | Existing match | Image |
| --- | --- | --- | --- | --- | --- | --- |
| Sidebar | Sidebar | Shared sidebar navigation shell with a page-content slot. | TrackerWorkPage | reuse | packages/hub/src/components/shared-primitives/Sidebar.svelte | [View](./layout-0.png) |

Main page components
| Part | What it does | Used by | Image |
| --- | --- | --- | --- |
| Tracker Work Page | The complete approved page. | — | [View](./artboard-0.png) |
| Plans section | Main Plans area under the page header. Contains the Plans heading and the status filter bar above the plan card list. Spans the full content width (about 1144px) and sits above the Scheduled section. | TrackerWorkPage | [View](./main-0.png) |
| Plan status filter buttons | Row of six pill-style toggle buttons that filter plans by status: All (2), Draft (0), Waiting for approval (1), Approved (1), In progress (0), and Done (0). Each button shows its label and a count badge. Reusable control. | TrackerWorkPage | [View](./main-1.png) |
| Plan cards | Two repeated plan article cards side by side in a row. Each card shows a plan title link-button, a status badge, a Harness or BuildFlexity tag, an updated or start time, a progress bar with an x/y steps count, and a step list. The Hub Plans page build card has a Show 6 steps disclosure button. The Vault import flow card lists its three steps. | TrackerWorkPage | [View](./main-2.png) |
| Scheduled section | Scheduled area below the Plans section, headed Scheduled. Shows day groups as repeated columns: Today (Morning brief weekdays at 07:30 and Nightly release check at 02:00 for Tomorrow) and Mon 7 Dec (Weekly backup verify at 08:00). Each run entry is a clickable block showing time, name, machine tag, and a Repeats indicator. | TrackerWorkPage | [View](./main-3.png) |
| Work in progress section | Section headed Work in progress with a count of 2 and the subtitle Soonest to finish first. Lists two in-progress items as rows: Harness UI Work - drawing missing screens (Harness, dcnuc3, Opus, 42 min remaining) and Lists build - part 3 of 7 (Harness, dcnuc3, 18 min remaining). | TrackerWorkPage | [View](./main-4.png) |

Shared components
| Part | What it does | Used by | Decision | Design library match | Image |
| --- | --- | --- | --- | --- | --- |
| Section heading | Level-2 heading that titles a page section. Visible in the primary as the text "Plans", "Scheduled", and "Work in progress". | Plans section, Scheduled section, Work in progress section | new | — | [View](./shared-0.png) |
| Day group heading | Level-3 heading that labels a day group of scheduled items. Visible in the primary as "Today", "Tomorrow", and "Mon 7 Dec". | Scheduled section | new | — | [View](./shared-1.png) |
| Filter pill button | Pill-shaped button that filters plans by status. Shows a status label and a trailing count. Visible in the primary as All, Draft, Waiting for approval, Approved, In progress, and Done. | Plan status filter buttons | new | — | [View](./shared-2.png) |
| Count badge | Small numeric badge showing a count. Visible in the primary beside the Work in progress heading (2) and inside each filter pill button (2, 0, 1, 1, 0, 0). | Filter pill button, Work in progress section | new | — | [View](./shared-3.png) |
| Card frame | Bordered or filled box that wraps a block of content. In the primary it appears as the article box around each plan's content. | Plan summary card | new | — | [View](./shared-4.png) |
| Plan summary card | Card built from the card frame that summarizes one plan. Shows a title button, a status badge, meta tags with updated and start text, a step progress bar, a plan step list, and a show steps button. Visible in the primary for "Hub Plans page build" and "Vault import flow". | Plan cards | new | — | [View](./shared-5.png) |
| Plan title button | Text button inside a plan card's heading that shows the plan name. Visible in the primary as "Hub Plans page build" and "Vault import flow". | Plan summary card | new | — | [View](./shared-6.png) |
| Status badge | Badge that shows a plan's approval state as text. Visible in the primary as "Waiting for approval" and "Approved". | Plan summary card | new | — | [View](./shared-7.png) |
| Meta tag chip | Small tag with a leading icon and a text value. Used for project, device, model, repeat, start time, and duration values. Visible in the primary as Harness, BuildFlexity, starts 22:00, dcnuc3, daniel-primary-mbp, Repeats, Opus, and 42 min or 18 min. | Plan summary card, Schedule item button, Work item row | new | — | [View](./shared-8.png) |
| Step progress bar | Progress meter made of a track and a fill. Reports how many plan steps are done, shown in the primary as 0 of 6 steps done and 0 of 3 steps done. The count text beside it is separate. | Plan summary card | new | — | [View](./shared-9.png) |
| Show steps button | Button with an icon and a text label that reveals a plan's full step list. Visible in the primary as "Show 6 steps". | Plan summary card | new | — | [View](./shared-10.png) |
| Plan step list | Unordered list of a plan's step texts shown inside a plan card. | Plan summary card | new | — | [View](./shared-11.png) |
| Plan step row | One repeated step entry in the plan step list. Shows the step text with a decorative icon. Visible in the primary as "Plan list with status filters", "Plan detail side panel", "Approve and start buttons", "Choose the Vault export file", "Map fields to login records", and "Show the duplicate check result". | Plan step list | new | — | [View](./shared-12.png) |
| Schedule item list | Group of scheduled items that sit under one day group heading. | Scheduled section | new | — | [View](./shared-13.png) |
| Schedule item button | Button-style row for one scheduled run. Shows a time, a label, and meta tags for the device and repeat setting. Visible in the primary as "Morning brief weekdays", "Nightly release check", and "Weekly backup verify". | Schedule item list | new | — | [View](./shared-14.png) |
| Work item list | Container that holds the work in progress rows. | Work in progress section | new | — | [View](./shared-15.png) |
| Work item row | One repeated work in progress entry. Shows a title, meta tags for project, device, and model, and a duration tag. Visible in the primary as "Harness UI Work - drawing missing screens" and "Lists build - part 3 of 7". | Work item list | new | — | [View](./shared-16.png) |

Non-visual modules
| Module | What it does | Used by | Repo path | Status |
| --- | --- | --- | --- | --- |
| Plans and schedule data store / API | Loads plans, scheduled runs and work-in-progress items for the signed-in workspace and exposes them reactively. | Plans section, Scheduled section, Work in progress section | NEW | new |
| Plan status filter controller | Holds the selected plan status, derives the count for each status, and returns the plans that match the filter. | Plan status filter buttons, Plans section | NEW | new |
| Plan progress and step disclosure helper | Computes completed-step counts and progress fraction for each plan, and tracks which plans have their step list expanded. | Plan cards | NEW | new |
| Scheduled day-grouping helper | Groups scheduled runs under their day labels and orders each group by start time. | Scheduled section | NEW | new |
| Work-in-progress ordering helper | Orders in-progress items so the ones closest to finishing appear first. | Work in progress section | NEW | new |
| Time and duration formatting helper | Formats update timestamps, start times, scheduled times and remaining durations for display. | Plan cards, Scheduled section, Work in progress section | NEW | new |

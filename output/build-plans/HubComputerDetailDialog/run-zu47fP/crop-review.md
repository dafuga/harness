| Component | Verdict | Visual finding | Image |
| --- | --- | --- | --- |
| HubComputerDetailDialog | OK | The full screenshot shows the whole primary page: the dialog with computer name, status, the reason and pressure card, resource rows, and running sessions, all uncut, plus the page it sits on. | [artboard-0.png](artboard-0.png) |
| Computer status | OK | The crop shows the complete summary block: the red reason line, the CPU and RAM targets line, and the warning pressure row, all within the card body. | [main-0.png](main-0.png) |
| Resource usage | OK | The crop shows all three resource rows (RAM, CPU · 1 minute, Startup disk) with their values, inside the complete card. | [main-1.png](main-1.png) |
| Running sessions | OK | The crop shows the Running sessions heading, the session link with its From chip, and the count note, all inside the complete card. | [main-2.png](main-2.png) |
| Card frame | OK | The crop shows a complete card-level group with its border and contents (reason line, usage line, pressure row), which serves as an intact representative instance of the frame. | [shared-0.png](shared-0.png) |
| Status summary card | OK | The crop shows the full card: the reason line, the CPU/RAM target line, and the pressure message row with its icon and text, with the card's top and bottom edges visible. | [shared-1.png](shared-1.png) |
| Resource breakdown card | OK | The crop shows the whole card with all three rows (RAM, CPU · 1 minute, Startup disk) and their values, with the rounded frame visible on all sides. | [shared-2.png](shared-2.png) |
| Sessions card | OK | The crop shows the full card: the 'Running sessions' heading, the session list item with its 'From {origin}' chip, and the '{count} without listed details' line. | [shared-3.png](shared-3.png) |
| Status badge | OK | The enlarged crop shows the complete pill-shaped badge with the small circle graphic and the '{status}' text, with no part cut off. | [shared-4.png](shared-4.png) |
| Section heading | OK | The crop shows the complete 'Running sessions' heading text in bold with no clipping of the glyphs and no other content beside it. | [shared-5.png](shared-5.png) |
| Resource metrics list | OK | The crop shows all three label and value rows (RAM, CPU · 1 minute, Startup disk) with their values, and nothing beyond the list. | [shared-6.png](shared-6.png) |
| Label and value pair | OK | The crop shows one intact RAM label and value pair, which is a valid representative instance of the repeated row. | [shared-7.png](shared-7.png) |
| Session list | fixed | The crop shows one session entry: the link '{session title}' and the 'From {origin}' chip, both fully visible. The list's own contents are present with no clipping, and no neighbouring heading or other section appears. | [shared-8.png](shared-8.png) |
| Session row | OK | The crop shows the complete session row: the session title link on the left and the From {origin} chip on the right. | [shared-9.png](shared-9.png) |

| Part | Attempt | Result | Reason | Model |
| --- | --- | --- | --- | --- |
| Session list | first try | rejected | Session list has the same picture as Session row: pick a container showing multiple items instead of a single item. | claude-opus-5-5 |
| Session list | retry 1 | passed | The crop shows one session entry: the link '{session title}' and the 'From {origin}' chip, both fully visible. The list's own contents are present with no clipping, and no neighbouring heading or other section appears. | claude-haiku-5-5 |

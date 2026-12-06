| Component | Verdict | Visual finding | Image |
| --- | --- | --- | --- |
| HubComputerDetailDialog | OK | The crop is the full page screenshot: sidebar, header chips, summary cards, lists and the centred dialog are all visible with nothing cut at the edges. The description defines this part as the entire primary page, so the surrounding app content belongs to it rather than being extra. | [artboard-0.png](artboard-0.png) |
| Health summary | OK | The beige card shows the red reasons line, the CPU and RAM percentages against their targets, and the yellow pressure-message row with its warning icon. The card border is complete on all sides with only a few pixels of margin, and no neighbouring content appears. | [main-0.png](main-0.png) |
| Capacity | OK | The complete beige card shows all three label-and-value rows (RAM, CPU · 1 minute, Startup disk) with their values and dividers. The card border is intact on every side, and no heading or neighbouring content is included. | [main-1.png](main-1.png) |
| Running sessions | OK | The card shows the Running sessions heading, the session row with its underlined title link and From origin chip, and the count line without listed details. The card border is complete, and nothing from other sections is included. | [main-2.png](main-2.png) |
| Card frame | OK | The crop shows one complete bordered, filled box (the Health summary card) with its own contents inside. As a generic frame, one intact representative instance suffices, and nothing beside the box is included. | [shared-0.png](shared-0.png) |
| Label and value pair | OK | Shows one intact instance: the 'RAM' label and the '{free} GB free of {total} GB' value, with no clipping and no extra content. | [shared-1.png](shared-1.png) |
| Session list | fixed | Shows one complete session entry: the underlined {session title} link on the left and the green From {origin} pill on the right, both belonging to the entry. No heading, count or other neighbouring content appears, and nothing of the entry is cut off. | [shared-2.png](shared-2.png) |
| Session row | OK | Shows the full wide strip for one session with its title link and 'From {origin}' caption, uncut and with no other parts. | [shared-3.png](shared-3.png) |

| Part | Attempt | Result | Reason | Model |
| --- | --- | --- | --- | --- |
| Session list | first try | rejected | The list box with the {session title} link and the From {origin} chip is complete, but the crop also shows the neighbouring 'Running sessions' heading above it and the '{count} without listed details' line below it, which the description places outside the list. | claude-haiku-5-5 |
| Session list | retry 1 | passed | Shows one complete session entry: the underlined {session title} link on the left and the green From {origin} pill on the right, both belonging to the entry. No heading, count or other neighbouring content appears, and nothing of the entry is cut off. | claude-haiku-5-5 |

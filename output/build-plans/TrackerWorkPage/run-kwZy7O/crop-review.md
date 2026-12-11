| Component | Verdict | Visual finding | Image |
| --- | --- | --- | --- |
| TrackerWorkPage | OK | The full page is shown, with sidebar, header, Plans, Scheduled and Work in progress, and nothing is cut off. | [artboard-0.png](artboard-0.png) |
| Plans section | OK | The crop shows the Plans heading, the status filter bar and both plan cards inside the section border, with no neighbouring content. | [main-0.png](main-0.png) |
| Plan status filter buttons | OK | All six pill buttons, from All 2 to Done 0, are fully visible with their count badges and no other content. | [main-1.png](main-1.png) |
| Plan cards | OK | Both plan cards are fully shown with titles, status badges, tags, progress bars, step lists and the Show 6 steps button, and no heading or filter bar is included. | [main-2.png](main-2.png) |
| Scheduled section | OK | The Scheduled heading and all three day columns (Today, Tomorrow, Mon 7 Dec) with their run entries are fully visible inside the section. | [main-3.png](main-3.png) |
| Work in progress section | OK | The crop shows the whole card: heading, count 2, subtitle, both in-progress rows with their meta and durations, and the card edges with margin. | [main-4.png](main-4.png) |
| Section heading | OK | The crop shows only the complete word "Plans" with no neighbouring content. | [shared-0.png](shared-0.png) |
| Day group heading | OK | The crop shows only the complete "Today" heading, with no extra content beside it. | [shared-1.png](shared-1.png) |
| Filter pill button | OK | The whole pill is visible, with its rounded outline, the All label and its trailing count 2, which belong to the pill. | [shared-2.png](shared-2.png) |
| Count badge | OK | The numeral 2 is fully visible, with a small amount of the badge's own beige fill around it and nothing else. | [shared-3.png](shared-3.png) |
| Card frame | OK | The crop shows the whole bordered card with its edges, title, badge, meta row, progress bar, step list, and button, all inside the frame. | [shared-4.png](shared-4.png) |
| Plan summary card | OK | The crop shows the complete card, including the title button, status badge, meta tags, progress bar, plan step list, and Show 6 steps button. | [shared-5.png](shared-5.png) |
| Plan title button | OK | The enlarged crop holds the full text 'Hub Plans page build' with margin on all sides and nothing else beside it. | [shared-6.png](shared-6.png) |
| Status badge | OK | The enlarged crop shows the complete pill-shaped badge with its border and the full text 'Waiting for approval'. | [shared-7.png](shared-7.png) |
| Meta tag chip | OK | The enlarged crop shows the full 'Harness' chip with its folder icon, text, and rounded border, with no other content. | [shared-8.png](shared-8.png) |
| Step progress bar | OK | The crop shows the meter's track as a thin rounded gray bar. The count text is not included, which is correct. | [shared-9.png](shared-9.png) |
| Show steps button | OK | The crop shows the whole button with its chevron icon and the full label 'Show 6 steps', with rounded edges on all sides and nothing beside it. | [shared-10.png](shared-10.png) |
| Plan step list | OK | The crop shows a representative set of three step items with the list's top divider. The list is not marked as a section, so a partial set of items is acceptable, and nothing unrelated appears. | [shared-11.png](shared-11.png) |
| Plan step row | OK | The crop shows one intact step entry, 'Plan list with status filters', with its radio-style icon and no cut-off edges. | [shared-12.png](shared-12.png) |
| Schedule item list | fixed | The crop shows one intact scheduled item: the 07:30 time, the 'Morning brief weekdays' title, the device line with its icon, and the 'Repeats' chip. Nothing is cut off, and each element belongs to that item, so a single representative instance suffices. | [shared-13.png](shared-13.png) |
| Schedule item button | OK | The crop shows the full card: time 07:30, the label, the device tag, the Repeats chip, and the chevron, with its border on all sides and only a small margin. | [shared-14.png](shared-14.png) |
| Work item list | OK | The crop shows the container with both rows, Harness UI Work - drawing missing screens and Lists build - part 3 of 7, with their tags, durations, and icons. Nothing is cut off. | [shared-15.png](shared-15.png) |
| Work item row | OK | The crop shows one complete row: spinner icon, title, Harness tag, dcnuc3 device, Opus model, and the 42 min duration. Nothing extra is included. | [shared-16.png](shared-16.png) |

| Part | Attempt | Result | Reason | Model |
| --- | --- | --- | --- | --- |
| Schedule item list | first try | rejected | Schedule item list has the same picture as Schedule item button: pick a container showing multiple items instead of a single item. | claude-opus-5-5 |
| Schedule item list | retry 1 | rejected | Schedule item list has the same picture as Schedule item button: pick a container showing multiple items instead of a single item. | claude-opus-5-5 |
| Schedule item list | retry 2 | passed | The crop shows one intact scheduled item: the 07:30 time, the 'Morning brief weekdays' title, the device line with its icon, and the 'Repeats' chip. Nothing is cut off, and each element belongs to that item, so a single representative instance suffices. | claude-haiku-5-5 |

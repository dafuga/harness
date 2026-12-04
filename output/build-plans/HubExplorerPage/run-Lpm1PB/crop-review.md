| Component | Verdict | Visual finding | Image |
| --- | --- | --- | --- |
| HubExplorerPage | OK | The full page is visible: sidebar, top bar, recent activity row, and the Pages panel with all seven rows, with nothing cut off. | [artboard-0.png](artboard-0.png) |
| Top bar | OK | The crop shows the whole header row: the 'Harness explorer' title, search input, filter icon button, and Refresh button, with no other content beside it. | [main-0.png](main-0.png) |
| Recent activity | OK | The single activity row is complete, with the icon tile, commit message, 'by Harness Pilot' author line, and '3 Dec 23:12' timestamp, and no neighbouring content. | [main-1.png](main-1.png) |
| Pages list | OK | The panel shows the 'Pages' header, the '7 pages' count, and all seven page rows with icons, titles, route paths, and timestamps, with the panel border intact. | [main-2.png](main-2.png) |
| Section heading | OK | The crop shows the h2 'Pages' with the smaller '7 pages' caption beneath it, which the description names as part of the Pages list heading, and nothing else. | [shared-0.png](shared-0.png) |
| Search input | fixed | The crop shows the whole rounded input field with its border. The decorative icon sits inside the field's bounds, so it is not a separate extra part. No neighbouring content is shown. | [shared-1.png](shared-1.png) |
| Filter icon button | OK | The crop shows the whole rounded button with its border and the single funnel icon, with no other content beside it. | [shared-2.png](shared-2.png) |
| Refresh button | OK | The crop shows the whole labeled button: the refresh icon followed by the visible text "Refresh", with its border intact. | [shared-3.png](shared-3.png) |
| Entry list | OK | The crop shows all seven entries (Home through Explorer) with their rows and dividers, and no heading or other neighbouring part. | [shared-4.png](shared-4.png) |
| Entry row | OK | The crop shows one complete row with the icon tile, "Home", "/home", and the timestamp "3 Dec 22:40", and nothing from neighbouring rows. | [shared-5.png](shared-5.png) |

| Part | Attempt | Result | Reason | Model |
| --- | --- | --- | --- | --- |
| Search input | first try | rejected | Crop blank, near-uniform or too small to identify. | claude-opus-5-5 |
| Search input | retry 1 | passed | The crop shows the whole rounded input field with its border. The decorative icon sits inside the field's bounds, so it is not a separate extra part. No neighbouring content is shown. | claude-sonnet-5-5 |

| Component | Verdict | Visual finding | Image |
| --- | --- | --- | --- |
| RevisionPickerDialog | OK | Full app page screenshot with sidebar, header and background cards, with the dialog overlaid; nothing missing. | [artboard-0.png](artboard-0.png) |
| Revision choices | OK | Top bar shows the Branch and Commit buttons, the feat/activity context line with its timestamp, and the Follow branch button, all whole. | [main-0.png](main-0.png) |
| Branch chooser | OK | Branch heading, filter field, feat/activity option with last month label, and the branch tip row are all visible. | [main-1.png](main-1.png) |
| Commit chooser | OK | Commit card shows its heading and the Commit updated Unknown row, complete within its border. | [main-2.png](main-2.png) |
| Card frame | OK | Both bordered panels, the Branch chooser box and the Commit chooser box, are shown whole with their contents. | [shared-0.png](shared-0.png) |
| Panel heading | OK | Shows both BRANCH and COMMIT headings, the two texts the part names, with nothing else beside them. | [shared-1.png](shared-1.png) |
| Filter text input | OK | Shows the search icon and the placeholder Filter branches inside the field, complete and with nothing extra. | [shared-2.png](shared-2.png) |
| Branch option list | fixed | Shows the single feat/activity option row with check icon and last month text, complete. | [shared-3.png](shared-3.png) |
| Branch option row | OK | Shows the full row with check icon, bold feat/activity and last month, intact and nothing beside it. | [shared-4.png](shared-4.png) |
| Label and value pair | OK | Shows Commit updated followed by its value Unknown, matching the described pair, with no other content. | [shared-5.png](shared-5.png) |
| Choice dropdown button | OK | Whole labeled button shows the Branch text, the branch icon and the chevron icon inside its border. | [shared-6.png](shared-6.png) |
| Follow branch button | OK | Whole button with its Follow branch label is visible inside its dashed border, with no extra content beside it. | [shared-7.png](shared-7.png) |

| Part | Attempt | Result | Reason | Model |
| --- | --- | --- | --- | --- |
| Branch option list | first try | rejected | Branch option list has the same picture as Branch option row: pick a container showing multiple items instead of a single item. | claude-opus-5-5 |
| Branch option list | retry 1 | passed | Shows the single feat/activity option row with check icon and last month text, complete. | claude-sonnet-5-5 |

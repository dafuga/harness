---
status: planned
shippedIn: null
---

# Scroll the Hub board and reminders

Tracker item `mqp8ca`.

- On wide displays, each board column has a bounded height and its own scroll area. The count stays visible above the cards.
- Long reminder groups scroll independently beneath their headings and counts. Short groups use their natural height.
- At phone widths, the selected board column and both reminder groups use the page scroll. Every supplied row is present without an expansion button.
- Linked Macs send all eligible cards from a project column up to the existing overall wire limit, including columns that exceed the former 15-card limit. The board retains its seven-day Done window and reports any rows omitted by the data source.
- New and edited Tracker item titles can contain up to 70 Unicode code points after trimming. The validation error directs longer details to the notes. Items with existing longer titles can still receive notes and status updates.
- The shared Home renderer serves Hub web, Mac and iPhone. Verify the desktop and phone layouts with the existing synthetic browser fixtures, then capture the released web layouts, installed Mac and physical iPhone.

Fixture runs use the existing browser test routes and synthetic Tracker projections. They make no paid calls. A production walkthrough has no incremental provider cost and is expected to take a few minutes after web publication and native installation. The Harness team maintains the fixtures alongside the Home projection.

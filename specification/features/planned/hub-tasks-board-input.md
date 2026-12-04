---
status: planned
shippedIn: null
unitIds: []
owner: eqgpe28ra9
reviewedAt: null
approvalItem: 6vbknxx5y0
designRevision: 9ccabdc96095a336e6f907972d31b7f13e05aefa
designCanvas: hub-tasks-page
reviewArtboard: designs/hub-tasks-page/Desktop.html
buildTarget: HubTasksPage
buildKind: page
reuseUnits:
  - hub.component.shared-primitives-sidebar
---

# HubTasksPage approved Board design correction

Show the task board with To do, In progress, Blocked and Done, the approved summary strip, project filters and agents dock. Phone uses the projected board tabs. Preserve the separate detail and dock states in the approved hub-board reference.

Render the approved page content in the shared Hub Sidebar and reuse the existing mobile navigation shell where it applies. Omit the obsolete global top bar.

## Approved artboards

| File | Role | Git blob |
| --- | --- | --- |
| Desktop.html | Four-column tasks board | 264b1f180b35347a7a67d8aeb24e59d27730d2d1 |
| Phone.html | Task status tabs and selected lane | 6263f24ca5b6b7124f3eac95a66b8e36f8b1dea7 |

## Acceptance criteria

- The page plan uses the approved Board or Lanes artboards pinned above.
- The implementation reuses the shared Sidebar and preserves the intended desktop and phone states.
- Standard component and route tests pass, with original desktop and phone captures inspected against the approved design.

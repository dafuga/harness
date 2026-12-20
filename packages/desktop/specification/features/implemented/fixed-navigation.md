---
status: implemented
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Fixed Navigation

## Overview

The shared app navigation remains at the viewport top while the catalog scrolls.

## Acceptance Criteria

- At desktop, tablet and phone widths, scrolling leaves the navigation at viewport y=0.
- Responsive navigation height remains in document flow so initial content is not hidden.
- Navigation links remain usable after scrolling and the existing shared navigation is reused.
- Opening Tasks from native navigation waits for the shared source. If the source is missing or fails to load, show that tasks are unavailable without presenting sample tasks or actions.

## Future Enhancements

- None in this repair.

## Hub Schedules

On Mac and iOS, Schedules uses the shared Hub reminders and calendar views. Read reminders and repeating jobs from the linked Tracker snapshot. Preserve the unavailable state when that snapshot is absent. Send reminder actions through the existing native bridge and use Chief of Staff chat for new requests.

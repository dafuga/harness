---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Hub Reminders page

## Overview

`/reminders` lists the signed-in user's Mac reminders inside the Hub frame. The page is `packages/reports/src/components/projects-sessions/hub-home/HubRemindersPage.svelte`, rendered by `packages/hub/src/routes/reminders/+page.svelte`. It reuses the Home reminder list, so Done and Snooze send the same `reminder-done` and `reminder-snooze` chat messages.

## Acceptance Criteria

- Signed-out visitors see the sign-in panel and no reminders.
- Signed in, the page shows one muted status line: "N in the next 14 days · M due now", or "Waiting for your Mac…" until the first snapshot arrives.
- Reminders are grouped Work and Personal; each row offers Done and Snooze.
- An empty snapshot shows the list's empty-state line.
- At 390px wide the page never scrolls sideways.

## Future Enhancements

- A New reminder dialog once the Mac exposes a create message.
- Side navigation with a due-count badge.

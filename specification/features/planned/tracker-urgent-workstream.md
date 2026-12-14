---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Tracker urgent workstreams

An urgent parent may declare ordered dependency IDs, each step's next action, and a review time. The item owner coordinates the workstream. A dependency can carry an intentional hold with a reason and its own review deadline.

- At two hours without meaningful progress on the next required dependency, the Tracker digest and Chief of Staff watchdog identify the workstream even when every dependency is blocked and no decision is open.
- The report includes the coordinating owner, oldest upstream blocker, next owner and action, most recent evidence, and the review deadline for any intentional hold. Overdue holds are actionable even while another step is healthy.
- Only evidence on eligible work counts. An ordinary note, repeated block, coordinator activity, downstream run or queued attempt leaves the clock alone. A fresh live observation on the next dependency counts when it shows activity.
- A stalled parent has one operational alert per episode. Verified progress or completion clears it. The alert does not change item statuses or create a Daniel decision.
- Verify with a disposable SQLite database and fake clock. A live drill costs no provider calls but needs at least two hours plus delivery time and a separate release. The fixture ages the #442 block and 17z1s7 hold instantly and captures the existing Chief of Staff sender with an in-memory port.

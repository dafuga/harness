# One Hub across web, Mac and iPhone

**Start with Tasks.** A person who marks an item done on their phone should see the same result on their Mac and the web. If the phone loses its connection, it should say whether the change is waiting, saved or failed.

Today the apps already share the task list and detail panel. They still assemble their data in several places. The native Tasks screen even has a fallback that shows sample work if its data source is absent. The normal app supplies that source. This is a risk found in code, not a report that someone saw fake tasks.

## What should change

- **Factories** read and change data. One place decides which tasks belong on the board. Another handles the selected task, its messages, decisions and undo.
- **Components** show the result and collect input. Reuse the same task row and detail panel everywhere. On a phone the panel opens separately. On a wide screen it sits beside the board.
- **Pages** put the pieces together. The Mac and phone can still use their own sign-in, storage and notifications. Private Vault approvals stay on the phone.

## What to keep and what to fix

Explore counts 34 factory designs. Ten build or test software. The other 24 serve the app. A factory can look complete just because it has generated files. Eight of the twelve generated pages have no route import in this snapshot. Several features work through older screens instead.

Keep the working parts. Make Explore show which screen actually uses each factory on each platform, and add the missing queued-work panel. Then move one screen at a time. Reminders is the clearest example of duplication. The web workspace, web shortcut and native workspace can show three different views. They should share the same reminders and actions while keeping calendar and list views.

## How to tell it worked

First prove that a missing source never shows sample work. Then open the same task on all three platforms, answer it once, check the saved result after reopening, and repeat with an offline change and a rejected change. Keep the previous screen available until the replacement passes. Apply that test to each feature before retiring its older path.

[Page map, evidence and proposed order](hub-architecture-proposal.md) · Source review only at `21d3ef0d3db`. No app changes or live device tests.

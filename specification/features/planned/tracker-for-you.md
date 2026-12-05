---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Tracker For you

Daniel can find updates and answers on their Tracker item and acknowledge them after reading. A session or Chief of Staff can post an update to a running or finished item with `tracker inform <id> "<text>"`. An update records the author and time and leaves the item's working status and any open decision intact. An update can say that an answer is pending and describe the next step.

## Acceptance criteria

- Unread updates appear in `tracker show`, `tracker digest`, and the owner Home count and filter on Hub web, Mac and iPhone.
- The first board column is For you on all three surfaces. It counts decision cards and unread information cards, with distinct colors and labels. Answering removes its decision card and marking information read removes its information card. Opening a card shows the unread messages and their authors and times. Daniel can mark the displayed messages read.
- `tracker read <id>` and the Home action preserve history. Acknowledging an older view preserves any newer message. Retrying an acknowledgement keeps the same result.
- Chief of Staff includes unread items on status ticks and uses the same feature to track questions it cannot answer immediately. Launch briefs instruct sessions when to post information.
- A local SQLite fixture exercises the journal, read API and digest at zero paid calls. Browser and native fixtures use synthetic messages without touching the live Tracker. The release is verified on each requested surface.

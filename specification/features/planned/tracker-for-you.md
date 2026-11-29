# Tracker For you

Daniel can find updates and answers on their Tracker item and acknowledge them after reading. A session or Chief of Staff can post an update to a running or finished item with `tracker inform <id> "<text>"`. An update records the author and time and leaves the item's working status and any open decision intact. An update can say that an answer is pending and describe the next step.

## Acceptance criteria

- Unread updates appear in `tracker show`, `tracker digest`, and the owner Home count and filter on Hub web, Mac and iPhone.
- The first board column is For you on all three surfaces. It counts decision cards and unread information cards, with distinct colors and labels. Answering removes its decision card and marking information read removes its information card. Opening a card shows the unread messages and their authors and times. Daniel can mark the displayed messages read.
- `tracker read <id>` and the Home action preserve history. Acknowledging an older view preserves any newer message. Retrying an acknowledgement keeps the same result.
- Chief of Staff includes unread items on status ticks and uses the same feature to track questions it cannot answer immediately. Launch briefs instruct sessions when to post information.
- A local SQLite fixture exercises the journal, read API and digest at zero paid calls. Browser and native fixtures use synthetic messages without touching the live Tracker. The release is verified on each requested surface.

## Verification setup

The existing fixture adapters supply synthetic Tracker items and a linked Mac response. They exercise the shared board and receipt handling without contacting a paid provider or a live Tracker. Test rejection of malformed acknowledgements and preservation of updates that arrive after a card opens. Use those fixtures for browser screenshots and the delivery video, with a visible MOCK label in the walkthrough. Update the fixtures with the feature when the linked response or receipt changes.

Allow about 15 minutes and no metered provider calls for the single installed web, Mac and iPhone acceptance pass. Verify the same acknowledgement from the real Home through a linked Mac and back through Tracker sync before closing the item.

# Live Chief of Staff conversation

Daniel can open Chief of Staff chat from Harness Hub and read the conversation from the active
Claude Code session on the primary Mac. The web and installed apps use the shared chat surfaces.
The iPhone reaches the conversation through its approved connection to the primary Mac.

## Acceptance criteria

- In the signed-in owner's chat, Claude's text replies and Daniel's messages appear within a few
  seconds as Markdown. Automated ticks start collapsed. Tool activity and credentials stay out.
- The primary Mac follows the process in the `cos` pane, including a changed session ID after
  `/clear`. The last observed conversation remains scrollable above a session divider.
- A send takes the existing Tracker path. The chat shows a sending state, keeps busy sends queued,
  and shows delivery when Claude accepts the message. The echoed prompt appears once.
- A physical iPhone send and the corresponding reply appear in the installed app.

## Verification

Tests use synthetic Claude session metadata, JSONL, and an isolated Hub transport. The fixtures
include a reset, a busy send, a partial record, and filtered private content. These tests make zero
Claude calls. Update the fixtures alongside the reader if Claude changes its session file format.
One release check uses Daniel's signed-in iPhone and one reply in the existing session. Allow
two to five minutes for delivery and readback after installation.

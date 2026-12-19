---
status: implemented
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Hub messages reach the session

Daniel, 26 Nov 2026 (esqhv8, part of dzmj43). Hub Home layout updated 27 Nov (qw2gn5).

- The Chief of Staff card shows its status and one action, Open chat. The conversation and
  composer open in a bottom-right overlay on desktop and a full-screen sheet on phone.
  Chief of Staff is reachable with or without a current Tracker item.
- Home callers can open the Chief of Staff overlay with an attached item. The overlay displays the
  item title and sends its title, ID and optional details in the next user-submitted message.
- A Needs You row and a notification for a specific item open the Chief of Staff widget with the
  current Tracker question and its tappable choices. Typed messages include that item's context.
- Each session's "Message" button opens its chat, which sends to that session's one live run,
  named as `<computer>#<run>`. A session without a live run can only take a Tracker note.
- The Hub hands a message to a linked Mac over the end-to-end encrypted device connection
  (`homeChat`, kind `message`), so it works with the Home upload off. The Mac stores it in the
  Tracker (`POST /messages`) as a note on its thread item: Chief of Staff's "Hub chat with Chief of
  Staff" item, or the session's own item.
- Chief of Staff messages go through the hub's Chief of Staff notification channel, the same
  destination the digest and needs-Daniel alerts use (else the Chief of Staff callback), as event
  `hub_message` with idempotency id `hub_message|<message id>`. They never depend on a tmux pane.
  A busy channel leaves the message stored with the reason ("Not delivered yet: ...") and retries;
  no channel refuses it: "Not delivered: Chief of Staff channel not configured".
- A session message is typed in by the run's own computer, only at an empty prompt of that run's
  pane. A run that has ended, been replaced or belongs to another item is refused and the message
  is never sent to a different session. Pane text is one line and never starts with `/` or `!`.
- If the addressed run ends before delivery (including between send and confirmation), the message
  stays refused for that run: a content-free pane-delivery alert per message goes to Chief of Staff,
  and the successor session's brief lists it under undelivered handoffs from earlier runs until it
  acknowledges it exactly once with `tracker reply`. A delivered receipt is recorded only when the
  run is still live at confirmation.
- Receipts, each a Tracker note keyed to the message id: stored, delivered (the channel took it,
  with its attempt id, or the prompt showed it submitted) and acknowledged (the session replied).
  A refusal says why.
- The session answers with `tracker reply <message id> <text>`; the delivered text says exactly
  that. The reply shows under the message in the Hub thread. The Hub re-reads every 3 s for 5
  minutes after a send.

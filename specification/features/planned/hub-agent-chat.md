---
status: planned
---

# Hub agent chat

Tracker item `fr2hsgn5xh` · Hub web, the Mac app and the iPhone app · design canvas `designs/agent-chat`

Chatting with an agent reads like chatting with a person. A chat shows what the agent wrote to
Daniel and what Daniel wrote back. The session itself (tool calls, terminal output, the agent's
notes to itself) is hidden. The sending device encrypts each message before upload. Paired
devices can open conversations from a local copy or download them from Cloudflare while the
agent's computer is asleep.

## What is a message

A row is saved and shown only when it is addressed to Daniel or written by him.

| Shown as a message                                       | Source                                    |
| -------------------------------------------------------- | ----------------------------------------- |
| What Daniel writes in the Hub, the Mac app or the iPhone | the existing chat send                    |
| What Daniel types at the computer into a session         | the session transcript reader (PR 611)    |
| The agent's reply to Daniel                              | `tracker reply`, or the turn's final text |
| Anything the agent decides to tell Daniel                | new `tracker say <id> "<text>"`           |
| A question that needs Daniel, with its choices           | `tracker flag`, after release             |
| Blocked, with the reason, and Finished, with the result  | `tracker block`, `tracker done`           |

Everything else between two messages is folded into one line, "Worked 6 min · 18 steps". Opening
it shows counts only (files read, files edited, commands, searches) and "Open the full session",
which is offered only in the Mac app. Tool input, tool output, file contents, automatic prompts
(the brief, check-ins, reminders, watchdog notices) and Tracker progress notes are never saved as
messages. Private and ignored items have no chat.

`tracker say` is new: today an agent can only answer a Hub message, so it cannot start a
conversation. The launch brief tells agents to use it for anything Daniel should read and to keep
using `tracker flag` for decisions.

## One chat per agent

A chat belongs to a Tracker item, or to Chief of Staff (`cos`). A new session on the same item
continues the same chat under a divider, "Birch started a new session". When the session ends the
chat stays readable; "Start a follow-up" starts a new session on the same item.

The Chief of Staff mirror from PR 611 uses the same store and view. Its transcript reader
selects Daniel-facing rows on the originating computer. That computer seals the rows before
upload. The Chief of Staff chat uses an opaque storage ID like any other chat.

## Surfaces

- Web and Mac: the chat dock in the bottom-right corner, 392px wide. Under 700px wide and on
  iPhone it is a full-screen sheet. No page or card has its own message box.
- "Chats" lists every agent: needs you first, then newest message. Each row is the avatar, name,
  state chip, one clipped line of the last message, its time and an unread count. Rows have no
  input and no actions; selecting one opens the chat.
- Agent cards on the Agents page and Home have no "Open chat" button. The whole card opens
  this dock on click or tap, with hover, pressed and keyboard-focus states.
- Search opens a view in the dock and searches decrypted titles and message bodies on this
  device. A new device reports indexing progress while it decrypts older pages.
- A signed-in browser without chat keys shows “Approve this browser” in the dock. A device
  with a missing or revoked grant shows “Chat is locked” and offers pairing or recovery.
  Locked views show a placeholder for previews and disable Send.
- Agent messages render with the safe Markdown renderer from PR 611. Links are real links that
  open in a new tab.
- A question is one card in the conversation: choices in a two-column grid on web and Mac, one per
  row on iPhone, "Other…" opens the existing answer dialog. After an answer the chosen choice is
  confirmed in place for about a second, then the card settles with a short fade.
- New messages fade in. The view stays at the bottom unless Daniel has scrolled up more than 48px;
  then a "New message" pill appears instead of moving the page.
- While the agent works on Daniel's message the chat shows "Birch is working · 2 min".
- Times are Lisbon time: today "14:05", then "Yesterday 17:40", then "Wed 2 Dec 17:40".

## Delivery states

The states and labels are the ones PR 611 uses, shown under Daniel's message.

| State             | Label                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------------- |
| Saved, on its way | Sending…                                                                                       |
| Agent is busy     | Queued · Birch is finishing a step                                                             |
| Computer asleep   | Queued, with a banner: "Laptop is asleep. Your messages are kept and delivered when it wakes." |
| Received          | Delivered                                                                                      |
| Refused           | Not delivered · reason, in red, with "Try again"                                               |

## Device approval and recovery

Use the [sealed account sync protocol](sealed-account-sync.md) and its device chain, enrollment,
key grants, recovery envelope and record format. Chat gets its own opaque scope. Development,
staging and production use independent chains and keys. The first setup finishes on an
authorized native device and registers a recovery device. Google sign-in proves account
ownership to the Hub. Verified device membership and a matching key grant unlock chat.

- **Mac and iPhone.** Persist device keys and verified chain checkpoints in platform storage.
  Use the existing native sealed-device implementation where available. Keep chat scope keys in
  Keychain or memory and retain old epoch keys only for devices authorized to read history.
- **Web Hub.** Create non-extractable WebCrypto device keys for this browser profile and keep
  them in IndexedDB with its verified chain checkpoint. An enrolled iPhone or Mac compares the
  pairing code with the browser and authorizes it locally using the existing enrollment flow.
  Pin the verified chain head during enrollment before accepting a grant. Clearing browser
  storage or changing profiles requires pairing again. The web app trusts the JavaScript served
  by the Hub origin. An actively compromised origin or an unlocked, compromised device can
  read chat that device can open. A read of the Worker, D1, backups or request logs yields
  ciphertext and routing metadata.
- **Lost device.** Revoke it on a remaining authorized native device. Rotate the chat scope,
  deny delivery and writes from the removed device, and distribute grants for the new epoch
  only to active devices and the recovery device. Pause new sends while rotation is incomplete.
  The removed device may retain the history it already accessed.
- **All devices lost.** Recover on a new trusted Mac or iPhone using the recovery secret stored
  in Credential Vault and the encrypted recovery envelope. Verify the recovered chain and
  historical grants, enroll the new device, and revoke the missing devices. The secret stays
  inside the trusted recovery flow. Without an approved device or recovery secret, old chats stay
  locked. Offer a fresh setup only after the owner confirms a reset.

## Storage

Cloudflare stores authenticated, padded envelopes plus the minimum metadata needed to authorize,
page, notify and deliver them. Clear metadata includes the account, registered public device
keys, opaque scope/chat/message IDs, epoch, revision, server sequence, receipt time, and sizes.
Delivery can additionally reveal the opaque destination device, attempt state and timing.
Titles, agent and project names, message text, previews, question and choice text, work counts,
and human-readable delivery errors are sealed. Push and socket notices carry opaque IDs or
watermarks. No message text belongs in Worker logs, analytics, push, or the legacy Hub outbox.

Use the existing sealed chain, grants, recovery and envelope validation. Add chat-specific
D1 indexes for bounded conversation paging and a sealed delivery queue:

- `agent_chats` stores one sealed summary per opaque chat ID. Monotonic revisions prevent a
  retry from overwriting a newer summary. Persist read cursors per account and chat using
  server sequences; derive unread counts without decrypting.
- `agent_chat_messages` stores authenticated envelopes indexed by opaque chat and sequence.
  Each sender reuses a stable opaque message ID across retries. Persist message insertion and
  delivery enqueue atomically. Authentication binds the chat and message to their scope and
  revision. Clients verify the envelope, membership, and logical IDs before rendering.
- Apply the existing credential filter on the writing device as defense in depth, then cap the
  text at 4,000 characters. The Worker checks the outer schema and envelope, size, authorized
  device, scope, epoch and routing IDs. A malformed request is rejected without logging its body.
  The Worker cannot redact or search message content. Keep chats for 12 months after their last
  message and apply the same expiry when evicting the encrypted device copy.

## Reading, searching and delivering

The initial list returns up to 100 sealed summaries. The message endpoint returns 30 rows at a
time, newest first with `before`, or new rows in chronological order with `after`. The clients
retain the newest 200 sealed messages per chat in their account-scoped cache. They decrypt the
first viewport locally, paint it, then fetch only newer rows. Older pages are fetched on scroll.
No client reads a terminal pane or rebuilds the thread from Tracker notes when opening a chat.

The search view builds an in-memory index from authenticated, decrypted records after unlock.
Queries and results stay on the device. Start with cached records, fill in encrypted older
pages in the background, and show “Searching downloaded messages” while indexing or offline.
Discard decrypted rows and the search index on lock, sign-out, account change or revocation.
An unlocked cached device can read offline after a previous successful unlock.

Daniel's client seals a reply before saving or sending it. Hub atomically appends the ciphertext
and queues it for the assigned enrolled Mac or writer. The writer decrypts it locally, checks
its binding to the conversation and target, passes the text to the existing local Tracker
delivery adapter, and acknowledges delivery using the same message ID. Repeated delivery
converges on that ID, including a retry after a lost acknowledgment. Queued replies survive
an offline writer. If a device loses its grant mid-delivery, pause and require a valid grant.
The sealed route never falls back to the plaintext `/api/hub-home/chat` path.

Web uses its signed-in Hub session. Mac uses its main process and native session. On iPhone,
the native Hub bridge admits only the required sealed-chat and enrollment methods. The Mac,
iPhone and web read Cloudflare directly after enrollment. The chat operations live under
`/api/sync/v1/chats/<scope>`. Each request carries a short-lived proof signed by the enrolled
device over its account, path, method and serialized body. D1 verifies the current chain
head when committing a write. Publish changes through the existing content-free account
notification path, then read using `after`. Reconcile queued delivery statuses separately
because an acknowledgment updates an existing message without advancing its sequence.

## Speed

| Measure                                           | Target       |
| ------------------------------------------------- | ------------ |
| Chat opened before on this device: messages shown | under 100 ms |
| First open on a device: messages shown (p95)      | under 400 ms |
| Chats list shown from the saved copy              | under 100 ms |
| A new agent message appears in an open chat       | under 2 s    |
| Daniel's message appears after Send               | same frame   |

Each surface records these with performance marks. The done proof lists the measured numbers for
web, Mac and iPhone, with the agent's computer asleep for the first three.

## Reuse

- Reuse the thread view, safe Markdown, composer, question card and delivery states from PR 611.
- Keep the Home and Agents entry points. Once a surface uses sealed chat, remove the thread
  derived from Tracker notes and disable the legacy plaintext send path for these conversations.
- Reuse local Tracker delivery and the account live socket. Chat message bodies use the sealed
  queue throughout, including delivery retries and the Chief of Staff conversation.

## Mock mode first

One real test (a live session answers a message) takes 2 to 5 minutes and spends model tokens, so
the first build task is a mock mode.

1. Switch: `HARNESS_AGENT_CHAT_MOCK=1` for the local Hub, the Mac app and the iPhone build. The Hub
   refuses to start with it on the production origin; a test covers that guard.
2. The mock sits behind the same chat source interface as the store and the Mac writer. The UI has
   no mock branches.
3. Fixtures, network-free and deterministic: seeded conversations, slow and refused replies,
   an asleep computer, questions, session changes and 200 messages for paging. Use synthetic
   devices for enrollment, locked/unlocked search, lost-device recovery and revocation. Run
   the actual seal/open code with test-only keys.
4. The dock header shows a MOCK badge and simulated replies say "Simulated reply"; logs say MOCK.
5. A test fails if a Tracker call or a Hub write happens while mocked.
6. Unit, browser and screenshot runs use mock mode. The opt-in release check budgets one live
   agent turn: Daniel's iPhone sends one message and all three surfaces receive the reply.
   Measure cold and warm opens with the writer asleep and record the authorized spend cap
   before starting the real check.
7. Whoever changes the message contract refreshes the fixtures in the same pull request.

## Integration dependencies

Reuse the sealed-account enrollment and rotation work in PR #333 and its independent
Credential Vault recovery flow. PRs #339 and #340 provide the browser and iPhone key and
cache paths. PR #611 provides the shared thread and delivery UI. Use synthetic enrolled
accounts while these integrations are pending. Real chat activation requires a verified
first-device setup, approved new-device enrollment, revocation, recovery after loss, and an
encrypted delivery adapter on the agent computer.

## Build order

1. Define sealed message and delivery contracts and build the deterministic mock mode.
2. Add opaque D1 storage and routes. Prove a unique plaintext canary stays out of captured
   Cloudflare requests, rows, notifications and logs, including errors and retries.
3. Wire device enrollment, local search and recovery. Verify native/web interop, revoked and
   wrong-scope rejection, and offline reopen from the encrypted cache.
4. Add `tracker say` and the local writer. Reuse delivery and the shared thread view from
   PR 611. Test duplicate sends, enrollment expiry, failed grants and lost acknowledgments.
5. Verify the three app surfaces with screenshots and load-time measurements. Ship web,
   Mac and iPhone through their authorized release paths. Switch Chief of Staff and other
   agent chats to the same sealed store when their writer and reader are ready.

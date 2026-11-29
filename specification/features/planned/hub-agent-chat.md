---
status: planned
---

# Hub agent chat

Tracker item `fr2hsgn5xh` · Hub web, the Mac app and the iPhone app · design canvas `designs/agent-chat`

Chatting with an agent reads like chatting with a person. A chat shows what the agent wrote to
Daniel and what Daniel wrote back. The session itself (tool calls, terminal output, the agent's
notes to itself) is hidden. Messages are stored in Cloudflare next to the Hub and open at once,
whether or not the agent's computer is awake.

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

The Chief of Staff mirror from PR 611 becomes the `cos` chat in this store. Its transcript reader
keeps choosing the rows; it writes them to the store instead of holding them in memory.

## Surfaces

- Web and Mac: the chat dock in the bottom-right corner, 392px wide. Under 700px wide and on
  iPhone it is a full-screen sheet. No page or card has its own message box.
- "Chats" lists every agent: needs you first, then newest message. Each row is the avatar, name,
  state chip, one clipped line of the last message, its time and an unread count. Rows have no
  input and no actions; selecting one opens the chat.
- Agent cards on the Agents page and Home keep "Open chat", which opens this dock.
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

## Storage

Two tables in the Hub's D1 database, scoped to the owner's account like `hub_home_chat`.

- `agent_chats`: chat id, agent name, project, computer, state, last message preview and time,
  last sequence number, Daniel's last read sequence number.
- `agent_chat_messages`: chat id, sequence number, message id, kind (`you`, `agent`, `question`,
  `blocked`, `finished`, `work`, `divider`), text, time, delivery state and reason, the question's
  choices, and for `work` rows the duration and counts.

Message ids make every write repeatable: writing the same id again updates the row. Text is cut at
4,000 characters and passes the existing credential filter (`sanitizeCosTranscriptText`) on the
Mac before upload, and again in the Worker. Chats are kept for 12 months after their last message.

Message text is readable by the Hub Worker, as queued messages in `hub_home_chat` already are.
This is a change from the live overview, which is never stored on the Hub. It is the open decision
below.

## Reading and writing

- `GET /api/agent-chats`: the Chats list, one query, at most 100 rows.
- `GET /api/agent-chats/<id>/messages?before=<seq>&limit=30`: one page, newest first.
  `?after=<seq>` returns only what is new.
- `POST /api/agent-chats/<id>/messages`: Daniel's message. It is saved as `Sending…`, placed in
  the existing `hub_home_chat` outbox, and the Mac is woken over the existing live socket.
- `PUT /api/agent-chats/ingest`: the Mac's batch of new agent messages, delivery changes and work
  lines, signed in with the credential it already uses for `/api/hub-home`. Tracker hands each
  message to the Mac app the moment it is written; the 20 second publish turn is only the retry.
- `POST /api/agent-chats/<id>/read`: Daniel's read position, so unread counts match on every device.
- After any write the Worker sends the existing content-free change notice with topic `chat`; open
  clients then ask for `?after=<seq>`.

Each device keeps the newest 200 messages of each chat in IndexedDB. Opening a chat paints that
copy first and then asks for what is new. Scrolling up loads 30 older messages at a time. No
client reads a terminal pane or rebuilds a thread from Tracker notes to open a chat.

The Mac app reads through its main process, which holds the Hub credential. The iPhone app adds
`/api/agent-chats` to the paths its native Hub session may call, so it reads Cloudflare directly
instead of asking a paired Mac. Both need an app release; the web Hub can ship first.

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

- `HubCosTranscript` (PR 611) becomes the one thread view for every chat; `HubDock`, `HubDockChat`,
  the composer, the question card and `cosChatPending` (which stops a sent message showing twice)
  stay as they are.
- `HomeMessage` gains the kinds above. The 20-message, 900-character thread built from Tracker
  notes is removed once all three surfaces read the store.
- The `hub_home_chat` outbox, the delivery receipts and the account live socket are unchanged.

## Mock mode first

One real test (a live session answers a message) takes 2 to 5 minutes and spends model tokens, so
the first build task is a mock mode.

1. Switch: `HARNESS_AGENT_CHAT_MOCK=1` for the local Hub, the Mac app and the iPhone build. The Hub
   refuses to start with it on the production origin; a test covers that guard.
2. The mock sits behind the same chat source interface as the store and the Mac writer. The UI has
   no mock branches.
3. Fixtures, network-free and deterministic: a reply, a slow reply, a busy agent, a refused
   message, a computer asleep, a question and its answer, a new session, a finished session, and a
   200-message chat for paging.
4. The dock header shows a MOCK badge and simulated replies say "Simulated reply"; logs say MOCK.
5. A test fails if a Tracker call or a Hub write happens while mocked.
6. Unit, browser and screenshot runs use mock mode. The one real check per release: Daniel's
   iPhone sends one message to a live session and its reply is read back on all three surfaces.
7. Whoever changes the message contract refreshes the fixtures in the same pull request.

## Build order

1. Mock mode and the message contract.
2. D1 tables and the Hub routes.
3. `tracker say`, and the Mac writer that sends messages and work lines to the Hub.
4. The shared thread view, Chats list and device copy. Web ships here.
5. Mac app release, then the iPhone app release.
6. Chief of Staff moves onto the store, after PR 611 lands.

## Open decision

Whether message text may be readable by the Hub in Cloudflare, or must be encrypted on the device
first using the sealed sync tables that exist but that no app uses yet. Readable storage ships
with the plan above. Encrypted storage keeps the earlier rule that the Hub cannot read Daniel's
work, adds device key sharing for every browser, Mac and iPhone, and takes several more days.

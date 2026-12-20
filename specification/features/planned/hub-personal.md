---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Work and Personal in Hub

Hub shows the owner's work and personal life in the same pages. One switch chooses Work, Personal or Both on Home, Tasks, the calendar and Agents. People and personal areas are agents on the Agents page. Every message an agent writes to someone waits in an editable Send card. A reply the owner owes someone is a normal task. This document is the design for review. Nothing is built yet. The web Hub is built first, then the Mac app and the iPhone app from the same screens.

## What this design changes from the last one

1. **No Personal page.** The earlier design put a calendar, people, drafts and images on one Personal page. That page is gone. Nothing is added to the sidebar or the iPhone tab bar.
2. **People are agents.** Dad, Uncle Henri, Family and Chores are agents on the Agents page next to the work agents. An agent is told what to do in plain words, which people to follow, and which tools it may use.
3. **Chess is played in the agent chat.** The agent shows the board after each move, and the owner answers in the same chat.
4. **A reply the owner owes is a task.** It appears in Needs you on the board and on Home like any other task. There is no separate drafts list.
5. **One switch for Work, Personal or Both** on Home, Tasks, the calendar and Agents.
6. **Every outgoing message uses the Send card**, with text the owner can edit before sending.
7. **Agent cards have no Open chat button.** The whole card opens the chat.

## Screens

The canvas is `designs/personal` (29 artboards, light and dark).

| Area                       | Web and Mac                                                                   | iPhone                                 |
| -------------------------- | ----------------------------------------------------------------------------- | -------------------------------------- |
| Switch and tag             | `ScopeSwitch`                                                                 | first row of every page below          |
| Home                       | `HomeDesktop`                                                                 | `HomePhone`                            |
| Tasks board                | `BoardDesktop`, `BoardPersonalDesktop`                                        | `BoardPhone`                           |
| Reply task                 | `ReplyItemDesktop`, `ReplyItemSentDesktop`                                    | `ReplyItemPhone`, `ReplyItemSentPhone` |
| Calendar                   | `CalendarDesktop`                                                             | `CalendarPhone`                        |
| Agents                     | `AgentsDesktop`, `AgentsPersonalDesktop`, `AgentsMac`, `AgentCardStates`      | `AgentsPhone`                          |
| New agent, tools, channels | `NewAgentDesktop`, `AgentToolsDesktop`, `AddToolDesktop`, `AddChannelDesktop` | `NewAgentPhone`, `AgentToolsPhone`     |
| Chess and Send card        | `ChatDesktop`, `ChatEditedDesktop`, `ChatMac`, `SendCardStates`               | `ChatPhone`, `ChatEditPhone`           |

## Work, Personal or Both

1. The switch is a three-part control: Work, Personal, Both. It sits next to the page title on web and Mac, and is the first row of the page on iPhone. It is the same control on Home, Tasks, the Reminders page with its calendar, and Agents.
2. The choice is remembered per person and follows them from page to page and between devices.
3. In Both, every task, reminder, calendar entry and agent carries a Work or Personal tag. The tag has an icon and a word, so it does not rely on colour. In Work or Personal the tag is left out, because every item is the same kind.
4. Counts inside a page (tiles, column counts, list counts) follow the switch. The alerts at the top and the badges in the sidebar always count both, so nothing that needs the owner is hidden by the switch.
5. An agent is Work or Personal. Its tasks, reminders and calendar entries take the agent's area. A task or reminder made by hand gets the area of the current view, or asks when the view is Both.
6. Computers and quota are shared and appear in every view.
7. The calendar is the month view of the Reminders page. It shows reminders and task due dates. On iPhone it shows one week and the selected day.

## People and personal areas as agents

1. **Add agent** opens a dialog on web and Mac and a full-screen sheet on iPhone, never a form inside a card. It asks for a name, the area, what the agent should do, the people to follow, and the tools it may use.
2. An agent can follow one person (Dad), several (Family) or none (Chores).
3. The agent page shows what it does, who it follows, the channels it is in, its tools and its open tasks.
4. **Tools** are how an agent reads messages: iMessage and SMS, Email, WhatsApp, Telegram, Slack, Calendar, Photos. Giving a tool asks what the agent may read. The recommended choice is only conversations with the people it follows. A tool that needs a sign-in shows Connect.
5. No tool lets an agent send by itself. Sending always goes through a Send card, and this cannot be turned off.
6. **Agent cards.** The whole card is one link that opens the chat. A small arrow shows it opens. Hover raises the background and strengthens the border. Pressed darkens the card until release. Keyboard focus shows a ring, and Enter or Space opens the chat. Each card is one tab stop.
7. **Channels.** Add to channel puts the agent in a Slack channel, a Telegram group or a Messenger group chat. The picker asks where, which channel or group, and how it behaves there: answers when mentioned (recommended) or reads along and answers when it can help. The agent page lists every channel the agent is in, with the kind, the number of people, how it behaves, and Remove. In a channel the agent posts as itself, never as the owner. A message in the owner's name still goes through a Send card.
8. **Chess.** When the other person moves, the agent posts the move and the board in the chat and opens a "Your move" task. The owner answers in the chat ("Nf3"). The provider may supply legal moves for this agent and position in `personal.chess.legalMoves`. Chat filters them through the board validator. Picking one appends its notation to this agent’s editable local draft. Only Send submits it. The agent writes the message for the other person as a Send card. After Send, the task closes.

## Send card

The Send card is the card from `outgoing-action-drafts.md`, with one change the owner asked for: the text can be edited in the card.

| State     | What the owner sees                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------- |
| Draft     | Channel, recipient and sending account. The message text. Discard and Send.                                         |
| Editing   | Tap the text and type. The card grows with the text. Undo changes brings back the agent's draft.                    |
| Edited    | Marked "Edited by you". The owner's version is the one that will be sent. The agent's draft is one tap away.        |
| Sending   | Controls are off until the result is known, so a second tap cannot send twice.                                      |
| Sent      | A receipt with the time, "edited by you" when it was, and a link to the sent message when the service provides one. |
| Discarded | Kept as a record. Nothing was sent.                                                                                 |
| Not sent  | Shown only when the service confirms it did not accept the message. Try again and Discard.                          |

1. The card appears in the agent chat and on the reply task, on web, Mac and iPhone. It is the same record in both places: sending or discarding in one updates the other.
2. Send delivers exactly the text shown. An edit creates a new revision, and approval is bound to the revision on screen, as in `outgoing-action-drafts.md`.
3. Email adds the subject, and the reply context when there is one.
4. In a list (the board and Home) the card is a short summary: who it is to, the channel, and up to three lines of the text. Send appears on the list card only when the whole text fits in those three lines. Otherwise the card shows Open. Editing always happens in the task or the chat, never in a list card.
5. This changes one line of `outgoing-action-drafts.md` ("It has no inline fields"): in the chat and on the task the text is edited in place. The separate Edit dialog is no longer needed for the text.

## Replies as tasks

1. When someone the owner follows is waiting for an answer, the agent opens a task in Needs you with a ready reply. It is a normal task: it has an area, an agent, history, and it counts in "need you".
2. The task shows the message that was received, a link to the conversation in the agent chat, the Send card, and history.
3. Send closes the task as done. Discard closes it without sending. Both are written to the task history with who did it and from which device.
4. A sent or discarded card leaves the list with the standard fade, after showing the result.

## Privacy

1. Tools read on the owner's own Mac. Message text is stored the way agent chats are stored (see `hub-agent-chat.md`), readable only on the owner's approved devices.
2. Personal items never appear in shared lists, shared links or another person's Hub.
3. Summaries the agent writes in chat are produced from the conversations the agent may read and nothing else.
4. Sample content in the designs is made up.

## Decisions for the owner

1. **Build it?** Web first in mock mode, then Mac and iPhone.
2. **First tools.** The first build connects iMessage and SMS, Email and Calendar. WhatsApp, Telegram, Slack and Photos follow.

## Build and proof

1. **Mock mode first** (the `mock-mode` skill applies). One real end-to-end test, a message read on the Mac, a reply drafted, edited and sent, takes an estimated 15 to 25 minutes with approvals and costs no messaging fees. One test switch, `HARNESS_PERSONAL_MOCK=1`, selects mock adapters behind the tool and delivery interfaces. A production guard refuses the switch in a production build and has an automated test. Fixtures are deterministic and need no network: two people, one chess game, one email thread, one failed delivery. The UI shows a MOCK badge and logs say MOCK. An automated test proves zero real sends and zero real reads in mock mode.
2. **Order.** The switch and tag on the four pages. Agents with an area, people and tools. The Send card with in-place editing in chat and on tasks. Reply tasks. Chess boards in chat. Then real tools one at a time.
3. **Web acceptance in mock mode.** Switch Work, Personal and Both on each of the four pages and see counts and tags follow. Create an agent that follows one person and give it a tool. Open its chat from the card with mouse, touch and keyboard. Play one chess move. Edit a Send card, send it, and see exactly one fake receipt in the chat and on the task. Discard another. Check at 1440 and 390 px in light and dark.
4. **One real check** before release, behind an explicit flag and limited to a message to the owner's own address.
5. **Not in the first build:** group conversations, voice messages, sending images from Hub, and shared family views.

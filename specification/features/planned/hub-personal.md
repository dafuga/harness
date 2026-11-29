---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Personal

Personal is a private page in Harness for the owner's own life: personal reminders on a calendar, a short list of important people with a summary of the correspondence with each, messages that wait for a Send tap, and images in the thread so a chess game by photo or diagram can be played from Harness. This document is the design for review. Nothing is built yet. The web Hub is built first, then the Mac app and the iPhone app from the same screens.

The [design canvas](../../../designs/personal/canvas.json) holds 22 artboards with made-up sample content, drawn on the shell of the [Hub pages canvas](../../../designs/hub-pages/canvas.json): the same sidebar, top alerts, cards, rows, chips, buttons and phone tab bar.

## What this design changes from the first one

- Calendar, today, drafts and people share one page. There is no second level of tabs to find.
- A person opens to a summary and a "Waiting on you" list beside one thread that merges every channel.
- The image viewer keeps the board in view while the reply is written, and earlier boards are one step away.
- A draft waits in the thread, where the whole message is readable, and is sent only by a tap on Send.
- Every iPhone screen fits 390 px. A script checks each artboard for overflow, clipping and console errors.

## Screens

| Artboard                                     | What it shows                                                                                                                                                                                                   |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PersonalDesktop`, `PersonalMac`             | Month calendar with reminders in the day cells, today's reminders under it, drafts waiting for Send, the people list and the latest images. Personal is a sidebar entry with a "Private to your devices" label. |
| `PersonalTablet`                             | The sidebar becomes the icon rail. The calendar spans the page, with today, drafts and images beside the people list.                                                                                           |
| `ReminderDesktop`, `ReminderPhone`           | A reminder opens in a dialog or sheet with its remind time, due date, repeat and list, plus Done, Snooze and Open in Tasks.                                                                                     |
| `PersonDesktop`, `PersonMac`                 | A row of people to switch between. Left: the summary, what is waiting on you, reminders about this person and their images. Right: one thread across Email and iMessage with filters and the composer.          |
| `DraftDesktop`, `DraftPhone`                 | After Review draft, the draft card sits at the end of the thread with From, To, In reply to, the full text, and Edit, Discard and Send.                                                                         |
| `ImageDesktop`, `ImagePhone`                 | The image at full size with zoom, earlier images in a strip, the message it came with, and a reply that keeps the image in view.                                                                                |
| `EditPersonDesktop`, `EditPersonPhone`       | Name and the channels linked to a person: Email, iMessage and SMS, Slack and Telegram, each linked, not linked or not connected.                                                                                |
| `DraftStates`                                | The draft card in every state: Draft, Sending, Sent, Discarded, Not sent, Delivery unconfirmed and Can't send yet.                                                                                              |
| `LockedDesktop`, `LockedPhone`               | A browser or phone that is not approved yet shows no names, counts, reminders or images, only how to unlock.                                                                                                    |
| `PersonalPhone`, `CalendarPhone`             | iPhone opens on this week, today's reminders, the draft banner and people. Month expands the calendar to the whole month with the tapped day under it.                                                          |
| `PersonPhone`, `ThreadPhone`, `ComposePhone` | A person has Summary, Messages and Images tabs. Message Dad opens a sheet with the image pinned above the text.                                                                                                 |
| `MorePhone`                                  | Personal is the first row under More on iPhone.                                                                                                                                                                 |

## Behavior

- **Lists stay compact.** A person row is a name, one status, when you last heard and a summary of at most two lines. Rows and cards never hold a text box. Writing happens in the person view, a dialog or a sheet.
- **Status says what is true now.** Reminders use Due now, Today 17:30 and a date. People use Your move, Waiting on you, Draft waiting and Quiet for 5 weeks. A person with nothing open has no chip. A passed date is never shown in red.
- **Calendar.** Each reminder is one Tracker item. Its remind time and its due date both appear on the calendar; when they fall on different days the due date gets its own outlined "Due:" entry. Date-only due dates stay on their day in every timezone. Times are shown in Lisbon time unless the owner picks another. Done and Snooze act on the Tracker item. New reminder opens the existing reminder dialog.
- **People.** The owner adds, orders and removes people and links each channel by address, number, Slack member or Telegram chat. Nothing is matched by display name. Only direct conversations are read; group chats and mailing lists stay out. Removing a person removes the copy in Harness and leaves the provider's history alone.
- **Summary.** One short paragraph for the last 30 days, with the number of emails and messages it came from and when it was written. "Waiting on you" lists the open questions with their channel and date; Reply opens the composer on that message. Refresh writes it again.
- **Thread.** Messages from every linked channel are merged by time. Each carries its channel and time, emails keep their subject, and the filters narrow to one channel or to images. Links open in a new tab and long links wrap.
- **Images.** Attachments show inline as thumbnails. The viewer opens at full size with zoom buttons and pinch, steps through the person's images in order, and offers a reply with the image still visible. A missing image shows "Image unavailable" and the thread stays readable. The first build shows received and sent images; attaching a new image comes later.
- **Messages.** The composer names the channel. Review draft creates the draft card; it never sends. Send is bound to the exact text, person, account and thread shown. Editing makes a new version that needs a new tap. Sending keeps the card in place with the buttons off. Sent and Discarded confirm and then fade out over about 300 ms. Not sent offers Try again only when the provider refused the message. Delivery unconfirmed keeps Send off so nothing is sent twice. When a channel cannot send, such as iMessage while the Mac sleeps, Send is off and the reason is shown.
- **Locked.** A device that has not been approved shows the locked screen. The sidebar shows a lock in place of a count.
- **Motion and access.** Dialogs, sheets and the viewer open with short eased transitions and honor reduced motion. Controls are at least 44 px. Light and dark themes use the Harness tokens. Focus returns to the control that opened a dialog.

## Data sources

| Source           | Read                                                                                                                                                 | Send                                                                                                                  |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Tracker          | The owner's personal reminder items with their due and remind times.                                                                                 | Done and Snooze through the existing reminder actions. Tracker stays the source of reminder timing and notifications. |
| Gmail            | Messages and attachments with the linked address, read on an enrolled owner device.                                                                  | The Gmail adapter of [outgoing drafts](outgoing-action-drafts.md), replying in the original thread.                   |
| iMessage and SMS | Direct conversations and attachments for the linked number, read by an approved reader on the enrolled Mac. Shows the last sync when the Mac sleeps. | A reviewed delivery driver on the Mac for that number. Send is off while the Mac is unavailable.                      |
| Slack            | Direct messages with the linked member in the chosen workspace.                                                                                      | The Slack adapter of outgoing drafts for that direct message.                                                         |
| Telegram         | The chosen personal chat through an owner-authorized reader.                                                                                         | A reviewed Telegram driver for that chat. Reading can work before sending does.                                       |

A channel that is not connected shows "Not connected" and leaves the others usable. Each source shows when it last synced. Reading starts with the last 90 days and loads older messages on request. Real reader and driver availability is checked per account during the build.

## Privacy

Personal uses the [sealed account sync](sealed-account-sync.md) design with its own scope, the same approach as device-encrypted agent chat.

- Reminder titles and times, people, linked addresses, messages, summaries, drafts, receipts and images are encrypted on an enrolled device before they sync. The server stores ciphertext and the minimum routing data. Push and live updates carry only a signal that something changed.
- Personal content stays out of shared Hub lists, counts, search, logs, analytics and notification text. Before Personal is enabled, existing personal Tracker items are checked on every shared surface and moved out.
- Only devices the owner approves hold the key. Other accounts, shared project devices and background agents have none. A lost device is revoked from another approved device, which rotates the key and pauses sending until that finishes. Revoking stops future access and cannot erase what a device already opened.
- Drafts, approvals and receipts for Personal messages live in the sealed scope, not in the shared outbox or the Chief of Staff feed. An enrolled owner device performs the send after it verifies the Send tap for that exact draft version.
- Images are fetched by the authorized reader, checked for type and size, stripped of metadata, and stored encrypted as a thumbnail and a full copy. Decrypted images are held in memory and released when the viewer closes or Personal locks.

## Decisions for the owner

1. **Who writes the summary.** A useful summary needs a language model. Recommended: the enrolled Mac writes it with the Claude account the agents already use, so the text of recent messages with that person goes to the model for that request and the stored summary is encrypted like everything else. The alternative uses no model and shows only dated excerpts, which is more private and much less useful.
2. **Web first.** The Hub web page is built first in mock mode, then Mac and iPhone.

## Not in the first build

Attaching new images to a message, group conversations, an agent drafting replies on its own, and editing reminder details from the calendar beyond Done, Snooze and New reminder.

## Build and proof

1. **Mock mode first** (the `mock-mode` skill applies). One real end-to-end test takes an estimated 15 to 25 minutes with approvals and costs no messaging fees; summaries use the existing Claude subscription. One test switch, `HARNESS_PERSONAL_MOCK=1`, selects deterministic readers, clock, device approval, image store, summary writer and a fake sender behind the existing adapter interfaces. Fixtures cover every source, a missing source, a sleeping Mac, an unknown and a duplicate address, a broken image, a revoked device, and for sending: edit, discard, success, duplicate tap, restart, refusal and an unconfirmed result. Mock clients show a MOCK badge and write MOCK in logs. Production refuses to start with the switch set, with an automated test for that guard and another proving that mock mode constructs no real provider and makes no paid call. The adapter owner refreshes fixtures when a provider response changes.
2. **Web.** Add the private route behind the owner and sealed-scope checks. Prove signed-out, other-account, unapproved-browser, revoked-device and stale-cache paths before any real data can appear.
3. **Web acceptance in mock mode.** Open a reminder from the calendar. Open a person, read the summary, open an image, zoom it and step to an earlier one. Write a reply, review it, discard it, write another and send it, and see exactly one fake receipt. Check both themes, keyboard order and reduced motion at desktop, tablet and phone widths with screenshots and a walkthrough video that shows MOCK.
4. **Mac and iPhone.** Repeat the acceptance on each installed app with the version read back, including device approval, reading offline and revoking a device.
5. **One real send.** Behind an explicit release flag and a cap of one message: a Gmail message to a dedicated test address, sent by the owner's tap on the real card, observed in the original thread with a matching receipt. Other channels stay read-only until their own real check passes.

---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Lists in Hub

Hub gets a Lists page. The owner makes lists, adds items, ticks them off, reorders and deletes them, and sees how far each list is. A list is Work or Personal, and the page uses the same Work, Personal, Both switch as Home, Tasks, the calendar and Agents (`hub-personal.md`). A list can be shown on Home with its progress, and can have a due date and a reminder. Agents can add items. A list can also have a few typed fields per row, an agent can keep its rows up to date, and the owner can approve a schedule that refreshes it. This document is the design for review. Nothing is built yet.

## Screens

The canvas is `designs/lists` (46 artboards, light and dark): 18 for lists and plain checklists, and 28 for fields, agent-kept rows and refresh.

| Area                        | Web and Mac                                        | iPhone                    |
| --------------------------- | -------------------------------------------------- | ------------------------- |
| Lists page                  | `ListsDesktop`, `ListsPersonalDesktop`, `ListsMac` | `ListsPhone`, `MorePhone` |
| One list                    | `ListDesktop`, `ListMac`                           | `ListPhone`               |
| New list                    | `NewListDesktop`                                   | `NewListPhone`            |
| Due date and reminder       | `ListDueDesktop`                                   | `ListDuePhone`            |
| Tracked lists on Home       | `HomeDesktop`                                      | `HomePhone`               |
| An agent adds from chat     | `ChatDesktop`                                      | `ChatPhone`               |
| Card, item and empty states | `ListCardStates`, `ListItemStates`                 | same sheets               |

Live lists. All sample content is made up.

| Area                           | Web and Mac                                         | iPhone                       |
| ------------------------------ | --------------------------------------------------- | ---------------------------- |
| A live list                    | `LiveListDesktop`, `LiveListMac`                    | `LiveListPhone`, `SortPhone` |
| Fields and summary             | `FieldsDesktop`                                     | `FieldsPhone`                |
| One row, and your edit         | `RowDetailDesktop`, `RowDetailMac`                  | `RowDetailPhone`             |
| History, Undo and removed rows | `HistoryDesktop`                                    | `HistoryPhone`               |
| Refresh settings               | `RefreshDesktop` (script), `RefreshMac` (agent run) | `RefreshPhone`               |
| Stale                          | `LiveStaleDesktop`, `LiveStaleMac`                  | `LiveStalePhone`             |
| Failed                         | `LiveFailedDesktop`, `LiveFailedMac`                | `LiveFailedPhone`            |
| Live list on Home              | `LiveHomeDesktop`, `LiveHomeMac`                    | `LiveHomePhone`              |
| Made from chat                 | `LiveChatDesktop`                                   | `LiveChatPhone`              |
| State sheets                   | `AgentRowStates`, `RefreshStates`, `LiveCardStates` | same sheets                  |

## The Lists page

1. **Where it is.** Lists is a page in the sidebar on web and Mac, after Reminders. On iPhone it opens from More, as the first row. The iPhone tab bar keeps its five tabs.
2. **Work, Personal, Both.** The switch from `hub-personal.md` sits next to the page title on web and Mac and is the first row on iPhone. It is the same control with the same remembered choice. In Both, each card carries a Work or Personal tag with an icon and a word.
3. **A list card** shows the name, a progress bar with "5 of 12 done", a date chip when the list has a due date, an On Home chip when it is tracked, and one line about the last change ("2 new from Family", "Changed Sun 29 Nov"). A dot marks items an agent added since the owner last opened the list.
4. **The whole card opens the list.** The card has no buttons, fields or menus. Hover, pressed and keyboard focus look like the agent cards. Each card is one tab stop, and Enter or Space opens it.
5. **Order.** Lists shown on Home come first, in the order they have on Home. The others follow by last change. A list with every item done moves to the end.
6. **The line above the cards** counts what the switch shows: "9 lists · 4 on Home · 55 items left".
7. **New list** opens a dialog on web and Mac and a full-screen sheet on iPhone. It asks for a name, the area, whether to show the list on Home, an optional due date, and which agents can add items. The area is preselected from the current view and must be chosen when the view is Both. After Create the list opens with the add field ready.
8. **Empty pages.** With no lists, the page says what lists are for and offers New list. When only the current tab is empty, it says where the other lists are.

## One list

1. A list opens as its own page on web and Mac ("Lists / Groceries") and full screen on iPhone with a back arrow.
2. **Adding.** One field, "Add an item", at the top of the list on web and Mac and at the bottom of the screen on iPhone. Enter or Add puts the item at the end of To do and keeps the field ready for the next one. Pasting several lines adds several items.
3. **Ticking.** One click or tap on the tick box. The box fills and the text is struck through at once. After about a second the row fades and moves to Done, and the rest of the list closes the gap. Undo on the row puts it back. Ticking a done item moves it back to To do.
4. **Editing.** Click or tap the text to change it in place. Enter saves, Esc cancels.
5. **Reordering.** Drag the handle on web and Mac, or long-press and drag on iPhone. A line shows where the row will land. With a keyboard, Alt and the arrow keys move the focused row. Done items keep the order they were ticked in.
6. **Deleting an item.** On web and Mac a delete button appears on the row on hover and on keyboard focus. On iPhone, swipe the row left. The row collapses, and a message offers Undo for 6 seconds.
7. **Done** sits under To do with a count. It shows the latest two and "Show more". Clear done removes the done items, with Undo.
8. **Text and links.** Long text wraps and is never cut. A link in an item is a real link that opens in a new tab.
9. **Edit list** changes the name or the area. **Delete list** asks once when the list still has items to do, then offers Undo.
10. Every row is at least 44 px tall, and the tick box, handle and delete button each have a 44 px target on iPhone.

## Tracking: Home, due date and reminder

1. **Show on Home** is a switch on each list. Tracked lists appear in a Lists card on Home with a small progress bar and "5 of 12". The card follows the Work, Personal, Both switch like the other Home cards. A row opens the list.
2. A tracked list with everything done shows All done on Home until the end of the day, then leaves the card. It comes back when items are added.
3. **Due date and reminder** reuse the Reminders model. A list can have a due date and time, and a reminder at the due time, the evening before, or none. The dialog is the same on New list and on an existing list.
4. A list with a date is a normal entry on the Reminders page and the calendar, named after the list with what is left ("Groceries · 7 left"). Done and Snooze work as they do for any reminder. Ticking the last item completes it.
5. When the date has passed and items are left, the list says Due now. It never says how late it is and is not shown in red.
6. A due list counts in the reminders alert at the top and in the Reminders badge, like any reminder. Lists add no badge of their own.

## Agents and lists

1. Each list names the agents that can add to it. New lists start with the agents of the same area, and the owner can remove any of them.
2. An agent on that list has one of two roles. **Can add**, the default, lets it **add items** and **tick items it finished itself**. **Keeps rows** also lets it update and remove rows (see Agents keep rows). In both roles only the owner renames the list, reorders it, deletes it or changes tracking.
3. An item an agent added says who and when ("Family added · 18:36") and is marked New until the owner opens the list. A tick by an agent says who and when the same way.
4. In the chat, each change an agent makes is shown as a small card: "Added to Groceries", the items, Undo and Open list. The card has no fields.
5. The owner can ask any agent in chat to add items or to start a list. A list started this way gets the agent's area and is not shown on Home until the owner turns that on.
6. Agents never send anything because of a list. A message to a person still goes through a Send card.

## Fields, summary and sorting

A plain checklist stays exactly as designed above. Fields are optional.

1. **Fields.** A row has a name and up to six fields. The row name is text or a person. A list holds at most 500 rows.
2. **Five field types.**

| Type   | Shows                                                   | Notes                                                           |
| ------ | ------------------------------------------------------- | --------------------------------------------------------------- |
| Text   | The words, wrapped and never cut                        | Links in the text are real links                                |
| Yes/no | Yes with a check mark, No, or Not checked               | No is never red. An empty value is Not checked, which is not No |
| Time   | "29 Nov 10:14", or "Today 13:09", in Europe/Lisbon time | Sorts by the moment, not by the text                            |
| Person | A name                                                  | Naming a person never sends them anything                       |
| Link   | A real link with a link icon, opening in a new tab      | The only field a click opens. A click elsewhere opens the row   |

An empty time, text, person or link shows a dash.

3. **One done state.** When a yes/no field is the counted field, rows have no tick box. Otherwise the tick boxes stay and mean what they did before. A row never has two ways to be done.
4. **Summary.** The header line is counted from the rows, so it always matches them: "9 of 21 approved". With an optional target it adds what is needed, "need 15 · 6 more", and marks the target on the progress bar. The keeper can add one line of its own text under it, such as the proposal, its end date and a link. That line is text, not a count. When a counted value is the owner's own edit, the summary says "Includes 1 value you set" and links to the row. For a dated list with a counted field, the reminder completes when the target is reached, or when every row is Yes if there is no target.
5. **Sorting.** On web and Mac a click on a column heading sorts ascending, then descending, then returns to list order. On iPhone one sort button opens a sheet, and choosing the current sort again reverses it. Empty values always come last. Sorting changes only the view: the stored order stays, and rows can be dragged only in list order. Each device remembers the sort for each list.
6. **iPhone rows** show the row name and the first two fields. The rest are in the row sheet.
7. **A row** opens in a side panel on web and Mac and a full-screen sheet on iPhone, with every field, where each value came from, and the row's history.
8. **Editing fields.** Edit list opens "Fields and summary": the row name and its type, the fields in order with their types, the counted field and the target. No form sits inside a row or a card.

## Agents keep rows

1. **One keeper.** A list has at most one agent that keeps its rows. The owner grants the role. An agent that creates a list from the owner's request keeps that list. Other named agents can still add. The list page says who keeps it, with Change.
2. **Stable row key.** Each kept row has a key that does not change when its text does, such as an account name. A keeper can add, update, remove or replace rows. A replace is compared by key, so a row that stays keeps its history and the owner's edits.
3. **One change set.** One write by the keeper is one atomic change set with one Undo. It names the list revision it was made from. If the list has changed since, nothing is written and the keeper reads the list again. It also names the fields it covers. Fields it does not name are left as they are, so a scheduled check that knows only approvals cannot erase messages or replies.
4. **Who and when.** Every kept row says "Quorum · updated 13:12", or added. The line changes only when a value really changes. A check that finds nothing new moves only the list's "Checked" time.
5. **What is new.** Changed fields are tinted and the row says Updated. A new row says New. Both clear after the owner leaves the list.
6. **The owner's edit wins.** A field the owner edits is held and marked "Your edit". The keeper still updates the row's other fields. If the keeper has a different value for a held field, the owner's value stays and counts, and the row says Differs. The row shows both values with their times and offers Keep mine or Use Quorum's. Using the keeper's value lets it update that field again.
7. **The owner's rows.** No agent can change or remove a row the owner added. A row the owner removed is not added back. History lists it under "Rows you removed" with Restore.
8. **History and Undo.** History lists change sets, newest first: who, when, how (refresh or chat) and what changed. Checks that changed nothing share one line. Undo puts the old values back as held values, so the next check leaves them alone. The message says so ("Undone. Quorum will leave 2 fields alone") and offers Allow updates, which History keeps after the 6 seconds. History is kept for 90 days.
9. **Large changes are held.** A change set that removes more than half the rows, leaves the list empty or changes the fields is not applied. The list shows it with Keep my rows and Apply change. Nothing changes and later checks wait until the owner chooses. It shows on the list, its card and the Home row, and sends no notification.
10. **A failed fetch writes nothing.** If the keeper cannot read a source, it reports a failed check. It never writes empty or guessed values.
11. A removed row fades over about 300 ms before the list closes the gap.

## Refresh

A refresh is a schedule that keeps one list up to date. A list has at most one.

### Creating one from chat

1. The owner asks in chat. The list is made at once, with the rows as they are now. Making it needs no approval.
2. The schedule is only proposed. A card in the chat asks "Keep it up to date?", says the schedule in one paragraph, and offers **Start refreshing** and **Change**. It has no fields. Change opens Refresh settings. Nothing runs until the owner starts it.
3. **What the owner approves:** how often, the method, the computer, the model, the daily limit, the sources it may read, and when it ends. For a check script it is also the exact script, recorded by its content hash. Changing any of these, including editing the script, stops the refresh until the owner saves again. An agent can propose a change but cannot approve one.
4. Start refreshing and Save go through Hub's own approval path, like Approve on a session card. A message from an agent is never an approval.
5. **An end is required:** a condition, a date, or both. The default is 30 days. A condition must have a latest date.

### Two methods

|              | Check script                                                                  | Agent run                                                                           |
| ------------ | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| What happens | A fixed script reads the sources and returns the rows. No model               | A short agent session reads the sources and writes the rows                         |
| Use it when  | The sources are structured and the rules are fixed                            | Reading the source takes judgement                                                  |
| Cost shown   | "No model use", checks a day, time per check, checks and failures over 7 days | Tokens a check measured over 7 days, checks a day, tokens a day, model, daily limit |
| Night        | Runs at any hour                                                              | Holds from 22:00 to 08:00 Lisbon                                                    |

Cost is shown in what is really spent. Agent runs show tokens and use the owner's quota, with no invented money figure. Before there are measurements the screen says "Not measured yet". The agent-run settings require a daily limit.

How often: every 15 minutes, hourly, every 3 hours or daily.

### Where the schedule shows

1. **The list page:** a Refresh card with the state, how often, how, cost and end, plus Check now and Pause. On iPhone it is one line with Refresh, which opens the settings sheet. Turn off refresh is at the bottom of the settings dialog, and in the sheet's more menu on iPhone.
2. **The list's card** on the Lists page: a Live, Stale, Refresh failed or Finished chip.
3. **The Home row:** the summary, a bar with the target mark, and "Checked 13:27", "Not checked since 11:12" or "Refresh failed · shows 12:42". A finished list leaves Home at the end of the day.
4. **The Scheduled page:** "Refresh: <list name>" with how often, method, computer, cost, next check and Pause.
5. **The session card** in chat (below).

### States

When more than one applies, the first in this table shows.

| State               | When                                                      | What the owner sees and can do                                                                                        |
| ------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Finished            | The end condition or date was reached                     | Final values and time. Nothing runs again. Neutral                                                                    |
| Paused              | The owner paused it                                       | Since when. Resume checks once at once. Missed checks are not run                                                     |
| A change is waiting | A large change is held                                    | Keep my rows or Apply change                                                                                          |
| Refresh failed      | 3 failed checks in a row, or failing past the stale limit | Red. Last good time, Try again, See the error. The keeper is woken to fix it. The owner is not pinged                 |
| Quiet for the night | Agent run, 22:00 to 08:00                                 | Next check at 08:00. Expected, so not stale                                                                           |
| Daily limit reached | Agent run, limit used up                                  | The limit resets at midnight, so the next check is at 08:00. Raising it is a Save in settings. Expected, so not stale |
| Stale               | No good check for two intervals plus 5 minutes            | Amber. "Not checked since 11:12" and why, such as the computer being offline. Choose a computer (a Save) or Pause     |
| Last check failed   | One or two failures, data still fresh enough              | A quiet line with the next try. No alarm                                                                              |
| Checking now        | A check has taken over 1 second                           | Rows stay usable                                                                                                      |
| Up to date          | Otherwise                                                 | Last and next check                                                                                                   |

Not started shows instead while the schedule is only proposed. When a list is stale or failed, the summary says "as of 11:12", its bar turns grey, and the rows say what was true then. Red is used only for a failure.

## Scheduling and the launch rule

`tracker-due-scheduling.md` says recurring items never launch.

**Check scripts need no change to that rule.** They can use the tracker's box jobs: a recurring item that runs a command at each occurrence, with no launch and no model. Box jobs have gaps the build must close first:

1. They run only on the hub's own computer, two scheduled jobs at a time, and only the hub's loopback API can set them. Choosing another computer needs new work. Until then the settings offer only the hub computer.
2. They keep only the first 8 KB of output, too little for 500 rows. The script needs another bounded way to return its rows.
3. A command runs under `/bin/sh` as the hub's user and is not sandboxed. The screens promise that a refresh "can change this list and nothing else". To make that true, the script gets no list credential and only returns rows, which the tracker checks and applies. It runs with no other write access, only the approved script content, and only the approved sources. Do not ship the promise before the limit exists.
4. A job still waiting or running makes the next occurrence be skipped. A list refresh keeps this: checks are never queued up or caught up.

**Agent runs need a rule change.** It is proposed here and not yet made. The implemented spec is not edited by this design. If the owner approves it, the sentence

> Only open tasks launch. Plans, reminders, blocked, parked, opted-out and recurring items, production deploys, unanswered asks, and personal or Chief of Staff agents never do.

gains this exception:

> Recurring items never auto-launch, except an owner-approved list refresh of the agent-run kind: at most one short, bounded run per occurrence.

The exception has these bounds:

1. The owner approved this exact schedule (see What the owner approves).
2. One run at a time for each list. If one is still running, the occurrence is skipped, not queued.
3. A run lasts at most 5 minutes and has a token cap. The list has a daily token limit.
4. It uses the cheapest model that can do the check.
5. It counts toward the host session cap and the limit of two automatic launches a minute, behind due tasks.
6. It keeps the 22:00 to 08:00 Lisbon hold. The global automatic-launch switch turns it off too.
7. It can write only its own list and read only the approved sources. It cannot send, post, deploy, spend or start other sessions.
8. It stops at the end condition or date.
9. Personal and Chief of Staff agents are still never launched. So in the first agent-run build, a Personal list can use only a check script.

## The list card in a session chat

A list shows in the chat as a session card of kind `list`, under the contract in `designs/session-cards/README.md`: a compact card, at most two one-tap buttons, no fields. A later block with the same `id` replaces the card in place, so a thread has one card for each list.

```ts
type ListCard = SessionCard<
	'list',
	{
		listId: string;
		// What was true when the card was sent. The client then reads the live list by listId.
		snapshot: {
			name: string;
			count?: { done: number; total: number; label: string; target?: number };
			latest?: string; // one line: the newest change
			checkedAt?: string; // ISO time
		};
		// Present while a schedule waits for the owner. Hub reads the terms from its own record.
		proposalRef?: string;
	}
>;
```

The client takes the refresh state from the live list, never from the payload. It also writes the approval paragraph from Hub's own record of the proposal, so the owner approves what will really run. Start refreshing goes through Hub's approval path and never through the agent. `LiveCardStates` shows the card proposed, loading, live, stale, failed and finished. Build it with or after the other session cards (`syvmhk`, `sqm1j6`, `9wtdzr`).

## First real example: block producer approvals

One list for each open `eosio.msig` proposal from a proposer account the owner names. The artboards use made-up accounts.

| Part                            | Content                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Rows                            | The 21 producers in the active schedule. The row key is the producer account                                                   |
| Fields                          | Approved (yes/no, counted), Approved at (time), Messaged (time), Reply (text), Thread (link)                                   |
| Summary                         | "9 of 21 approved", target 15, then the proposal, its latest date and a link                                                   |
| Written by the check script     | The rows, Approved and Approved at                                                                                             |
| Written by the keeper from chat | Messaged, Reply and Thread. The script never covers these fields                                                               |
| Reads                           | Public chain data only: the active producer schedule, the proposal, its approvals and approval invalidations. It signs nothing |
| Schedule                        | Every 15 minutes, check script, no model use. Ends when the proposal is executed or cancelled, or at its expiry                |

1. Approved and its time come from the proposal's provided approvals. An approval older than that account's latest invalidation does not count, as the contract itself rules. A producer that withdraws goes back to No.
2. When the active schedule changes, the check replaces the rows by key. History says who came and who left.
3. The chain removes the proposal's rows once it is executed or cancelled. A missing proposal is therefore never written as an empty list or as 0 approvals. The check confirms how it ended from chain history, keeps the last rows and finishes. If it cannot tell, the list says "Proposal closed". If it cannot confirm the proposal is gone, the check has failed.
4. Each proposal is its own list, and the owner approves each schedule once. Finding a new open proposal can lead the keeper to propose a list, never to start one's schedule.

## Motion and feedback

1. Every click or tap shows a pressed state at once.
2. Nothing disappears instantly. A ticked or deleted row first shows the result, then fades or collapses over about 300 ms while the list closes the gap.
3. Dialogs and sheets open and close with a short eased transition. Reduced motion turns the movement off and keeps the state changes.

## Privacy

1. Lists are stored with the owner's other Hub data and sync between the owner's web, Mac and iPhone.
2. Personal lists never appear in shared links, project views or another person's Hub.
3. An agent sees only the lists it is named on.
4. A refresh reads only the sources the owner approved and sends nothing to anyone.
5. Sample content in the designs is made up.

## Decisions for the owner

1. **Build it?** Through the same route as the Work and Personal build: contracts first, then module jobs, web first, then Mac and iPhone.
2. **Lists on iPhone.** This design opens Lists from More and keeps the five tabs, because tracked lists are already one tap away on Home. The alternative is a Lists tab in place of Agents or Reminders.
3. **Agents add without asking.** This design lets a named agent add items directly, with Undo, because adding to a list sends nothing to anyone. The alternative is that each addition waits for a tap.
4. **Live lists.** Approve fields, agent-kept rows and refresh as drawn.
5. **Which refresh first.** The recommendation is to build check-script refresh first, which keeps the launch rule as it is, and to decide on the agent-run exception when agent runs are built. The alternative is to approve the exception now.

## Build and proof

1. **Mock mode first** (the `mock-mode` skill applies). One real end-to-end test, a list made on the web, an item added by an agent from a real message, a reminder firing at its due time and the tick seen on iPhone, takes an estimated 10 to 20 minutes and uses model quota for the agent turn. A real live-list test adds an estimated 45 to 60 minutes: two 15-minute checks and a wait past the 35-minute stale limit. A check script costs no money or model use. An agent run costs quota, roughly 6,000 tokens a check by the sample figure, which is not yet measured. Tests and captures therefore run mocked. The existing switch `HARNESS_PERSONAL_MOCK=1` is extended with list fixtures, a fixed clock for due dates and a fake agent that adds two items. For live lists it adds a clock the test can move for refresh, and a fake check script and fake keeper behind the same interfaces as the real ones. Their fixed results cover no change, a change, a new and a removed row, a differing held value, a large change, a failed fetch, a missed run, a closed proposal and a reached daily limit. The production guard and its automated test cover the new fixtures. The UI shows the MOCK badge and logs say MOCK. An automated test proves no agent call, no chain or other source request and no notification leaves in mock mode. Whoever changes the card payload, the check's output shape or a source's response updates the fixtures in the same change.
2. **Order.** Mock mode. Lists and items with add, tick, edit, reorder and delete. The Lists page with the switch. Show on Home. Due date and reminder through the Reminders model. Agents adding and the chat card. Then fields, summary and sorting. Then kept rows with held edits, history and Undo. Then check-script refresh with its states and limits, and the producer approvals list. Then the session card, with or after the other session cards. Agent-run refresh comes last and only with the approved rule change. Web comes first, then Mac and iPhone. All of it goes through contracts and module jobs.
3. **Web acceptance in mock mode.** Create a list in each area. Add five items, tick two, undo one, edit one, reorder with the mouse and the keyboard, delete one and undo. Switch Work, Personal and Both and see cards, counts and tags follow. Turn on Show on Home and see the progress on Home change after a tick. Set a due date, see the list on Reminders and the calendar, and tick the last item to complete it. Let the fake agent add two items and undo from the chat card. Check at 1440 and 390 px in light and dark.
4. **Live-list acceptance in mock mode.** Make the producer list from chat and see that nothing runs before Start refreshing. Sort by every heading and on iPhone from the sort sheet. Run a change, then edit that field, run a differing value and choose each answer. Undo a change set and see the next check leave it alone. Remove a row and see it stay removed. Send a large change and a failed fetch and see no row change. Move the clock through every refresh state, pause and resume, and reach the end condition. Change an approved term and see the refresh wait for Save. Check the list, its card, Home, Scheduled and the session card at 1440 and 390 px in light and dark.
5. **One real check** before release, behind the explicit flag `HARNESS_LISTS_REAL_CHECK=1`: one agent adds one item to one list on the owner's own account, and one check script reads one real open proposal once. The agent turn is capped at 20,000 tokens. When agent runs are built, one real run joins under the same cap.
6. **Not in the first build:** refresh on a computer other than the hub's, repeating lists, due dates on single items, sharing a list with another person, attachments, and changes made on iPhone without a connection (the page then shows the last loaded list and says it is offline).

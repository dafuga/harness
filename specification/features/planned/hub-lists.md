---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Lists in Hub

Hub gets a Lists page. The owner makes lists, adds items, ticks them off, reorders and deletes them, and sees how far each list is. A list is Work or Personal, and the page uses the same Work, Personal, Both switch as Home, Tasks, the calendar and Agents (`hub-personal.md`). A list can be shown on Home with its progress, and can have a due date and a reminder. Agents can add items. This document is the design for review. Nothing is built yet.

## Screens

The canvas is `designs/lists` (18 artboards, light and dark).

| Area                        | Web and Mac                                        | iPhone                    |
| --------------------------- | -------------------------------------------------- | ------------------------- |
| Lists page                  | `ListsDesktop`, `ListsPersonalDesktop`, `ListsMac` | `ListsPhone`, `MorePhone` |
| One list                    | `ListDesktop`, `ListMac`                           | `ListPhone`               |
| New list                    | `NewListDesktop`                                   | `NewListPhone`            |
| Due date and reminder       | `ListDueDesktop`                                   | `ListDuePhone`            |
| Tracked lists on Home       | `HomeDesktop`                                      | `HomePhone`               |
| An agent adds from chat     | `ChatDesktop`                                      | `ChatPhone`               |
| Card, item and empty states | `ListCardStates`, `ListItemStates`                 | same sheets               |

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
2. An agent on that list can **add items** and **tick items it finished itself**. Only the owner renames, reorders, deletes or changes tracking.
3. An item an agent added says who and when ("Family added · 18:36") and is marked New until the owner opens the list. A tick by an agent says who and when the same way.
4. In the chat, each change an agent makes is shown as a small card: "Added to Groceries", the items, Undo and Open list. The card has no fields.
5. The owner can ask any agent in chat to add items or to start a list. A list started this way gets the agent's area and is not shown on Home until the owner turns that on.
6. Agents never send anything because of a list. A message to a person still goes through a Send card.

## Motion and feedback

1. Every click or tap shows a pressed state at once.
2. Nothing disappears instantly. A ticked or deleted row first shows the result, then fades or collapses over about 300 ms while the list closes the gap.
3. Dialogs and sheets open and close with a short eased transition. Reduced motion turns the movement off and keeps the state changes.

## Privacy

1. Lists are stored with the owner's other Hub data and sync between the owner's web, Mac and iPhone.
2. Personal lists never appear in shared links, project views or another person's Hub.
3. An agent sees only the lists it is named on.
4. Sample content in the designs is made up.

## Decisions for the owner

1. **Build it?** Through the same route as the Work and Personal build: contracts first, then module jobs, web first, then Mac and iPhone.
2. **Lists on iPhone.** This design opens Lists from More and keeps the five tabs, because tracked lists are already one tap away on Home. The alternative is a Lists tab in place of Agents or Reminders.
3. **Agents add without asking.** This design lets a named agent add items directly, with Undo, because adding to a list sends nothing to anyone. The alternative is that each addition waits for a tap.

## Build and proof

1. **Mock mode first** (the `mock-mode` skill applies). One real end-to-end test, a list made on the web, an item added by an agent from a real message, a reminder firing at its due time and the tick seen on iPhone, takes an estimated 10 to 20 minutes and uses model quota for the agent turn. Tests and captures therefore run mocked. The existing switch `HARNESS_PERSONAL_MOCK=1` is extended with list fixtures, a fixed clock for due dates and a fake agent that adds two items. The production guard and its automated test cover the new fixtures. The UI shows the MOCK badge and logs say MOCK. An automated test proves no agent call and no notification leaves in mock mode.
2. **Order.** Lists and items with add, tick, edit, reorder and delete. The Lists page with the switch. Show on Home. Due date and reminder through the Reminders model. Agents adding and the chat card. Then Mac and iPhone.
3. **Web acceptance in mock mode.** Create a list in each area. Add five items, tick two, undo one, edit one, reorder with the mouse and the keyboard, delete one and undo. Switch Work, Personal and Both and see cards, counts and tags follow. Turn on Show on Home and see the progress on Home change after a tick. Set a due date, see the list on Reminders and the calendar, and tick the last item to complete it. Let the fake agent add two items and undo from the chat card. Check at 1440 and 390 px in light and dark.
4. **One real check** before release, behind an explicit flag: one agent adds one item to one list on the owner's own account.
5. **Not in the first build:** repeating lists, due dates on single items, sharing a list with another person, attachments, and changes made on iPhone without a connection (the page then shows the last loaded list and says it is offline).

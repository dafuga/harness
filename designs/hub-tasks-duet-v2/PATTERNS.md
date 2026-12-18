# Hub Tasks: one look on iPhone and Mac

Tracker q1snzk6qff. Design only. Nothing is built until Daniel says yes.
References: the description of Daniel's two iPhone screenshots (primary), the Mac
captures and the public App Store images. The captures are private and stay out of Git.

## Patterns

1. **Layout.** iPhone shows the list, then the task page. Mac shows the same two
   pages side by side, with the sidebar in place of the tab bar. Same parts, same order.
2. **Navigation.** iPhone: round menu button, centred "Tasks", a pill with widgets and
   avatar, floating pill tab bar. Task page: back, section name with page dots (swipe
   to the next task), "…" menu. Mac: "1 of 5" with previous and next arrows.
3. **Sections.** Important, Scheduled, Resolved, Archived. Each has a count and folds.
   Important is open; the others start closed.
4. **Rows.** No cards and no borders. Status icon, one-line title, short time. Grey
   second line: state, then next step.
5. **Colour.** Near-black background with neutral greys. Only the state word has colour:
   blue Working, amber Needs input, green Ready for you. Waiting is grey.
   Harness gold replaces the reference's orange and dark red.
6. **Type.** 26 task title, 22 list heading, 16 row title, 14 second line, 13 time.
7. **Spacing.** 16 side gutter on iPhone, 24 on Mac. Rows 10 above and below. Buttons 44 high.
8. **Adding and replying.** "Add a task…" with a mic at the bottom of the list, "Reply to
   task" with + and mic at the bottom of the task page. Reply replaces Follow up.
9. **Task page.** Title, short summary, state and last update, then the steps card
   (earlier steps folded, current step bold, latest report), then the conversation.
10. **Empty states.** One icon, a short title and one sentence.

## Daniel's rules kept

- Answers sit under the row that asks, with the full explanation. When the task is open
  on Mac, they show only on the task page, so the question never appears twice.
- One-tap Done under a row that is ready for Daniel, and at the top of the task page,
  with Undo. Done is hidden while a question is open, as pj28qg does.
- Nothing inside a row needs typing. Replies happen on the task page.
- Work / Personal / Both stays under the heading. A Settings switch removes it and gives
  one list; tasks keep their label.
- Plain rows replace the 4 December "square tiles" rule on this page only, because
  Daniel picked these rows on 17 December.

## Which section a task goes in

| Section | Tasks |
| --- | --- |
| Important | needs an answer, ready for Daniel, working, or waiting on someone, in that order |
| Scheduled | has a later start, repeats, or is queued and not started |
| Resolved | finished in the last 7 days |
| Archived | finished earlier, or ignored |

## Build notes

- Reuse `HubScopeSwitch`, the Tasks page question card, and pj28qg's Done and follow-up
  path. The follow-up text comes from the reply field instead of a separate sheet.
- New shared parts: list section, task row, status icon, steps card, message bubble,
  bottom input. Both sizes use the same ones.
- The neutral greys are new values for the shared app colour tokens. Add them there and
  decide whether every Hub page or only Tasks uses them.

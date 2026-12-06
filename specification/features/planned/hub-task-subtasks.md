---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Tasks and subtasks in Hub

Every tracker item is either a task or a subtask. A task is something the owner asked for. A subtask is work a session started because of a task. Task lists show tasks only, and each task that started subtasks shows how many, as “3 subsessions”. A subtask that needs the owner is never hidden: it shows on its task.

This is a design. The build is a separate item and adds no code here.

## Screens

The canvas is `designs/task-subtasks` (17 artboards, light and dark).

| Artboard                                                         | Shows                                                                              |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `TasksDesktop`, `TasksMac`, `TasksPhone`, `TasksPhoneProgress`   | The default: subtasks hidden, a chip on each task that started some                |
| `TasksDesktopSubtasks`, `TasksMacSubtasks`, `TasksPhoneSubtasks` | Show subtasks switched on                                                          |
| `TasksDesktopExpanded`, `TasksMacExpanded`, `TasksPhoneExpanded` | A task's subsessions listed in place                                               |
| `TasksDesktopDetail`, `TasksMacDetail`, `TasksPhoneDetail`       | A subsession needs the owner: the task opens with the question and its subsessions |
| `TasksDesktopNone`, `TasksPhoneNone`                             | No subtasks anywhere                                                               |
| `CardStates`                                                     | Every chip state, the subtask card and the switch                                  |
| `Rules`                                                          | The data rule and the command-line default                                         |

The web and Mac boards are the same layout in different window chrome. The phone artboards serve both the iPhone app and Hub web at phone width.

## The data rule

Each item gets a kind: `task` or `subtask`.

**Task.** The owner asked for it: made in Hub, the Mac app, the iPhone app, chat or the command line, or made by Chief of Staff passing on an owner request.

**Subtask.** A session, an agent, the launcher or the watchdog made it while working on another item. It always has a parent.

Set on create:

- An item made from inside a running session becomes a subtask of that session's item.
- `tracker add --parent <id>` from a session makes a subtask.
- An item the owner or Chief of Staff makes is a task, with or without a parent link.

Existing items:

- Parent set: subtask.
- No parent: task, even if a session made it. The build lists these with a count so the owner can review them.
- Parent deleted: task, so nothing disappears from view.

By hand, in the item's detail: “Show as a task” on a subtask keeps the parent link and puts the item in the list. “Move under a task” on a task makes it a subtask. Both can be reversed.

Older clients and scripts keep working: the field is added, nothing is renamed, and an item without the field reads as a task.

## What the number counts

“3 subsessions” is the number of subtasks the task started, at any depth.

- Running the same subtask again does not add one.
- Finished subtasks stay in the count, so the number never shrinks as work completes.
- A task with none shows no chip. There is never “0 subsessions”.

The count is subtasks, not runs, because it then equals the rows in the expanded list, and a retry does not make a task look busier than it is.

## Task lists

Applies to Hub Tasks on web, Mac and iPhone, the task rows on Home, and `tracker list`.

**Default.** Only tasks. The line above the board says how many subtasks are hidden: “11 tasks open · 11 subtasks hidden”.

**Show subtasks.** A labelled switch beside New task (on a phone, under the column tabs). It is off each time Tasks is opened. When on, subtask cards appear in the column of their own status, dashed, with their task named on top. A subtask sits indented under its task when both are in one column; otherwise it closes its column at full width. Task cards never change column when the switch flips.

**No subtasks.** The switch stays in place, dimmed, beside “no subtasks right now”.

**Search and filters** also match hidden subtasks. A match shows its task.

## The chip

A small button on the task card: a state dot, “3 subsessions”, and a chevron.

| Dot    | Meaning                      |
| ------ | ---------------------------- |
| Red    | A subsession needs the owner |
| Amber  | A subsession is blocked      |
| Green  | A subsession is running      |
| Grey   | Queued only                  |
| Hollow | All finished                 |

The most urgent state wins, in that order. The chip also carries the breakdown as its label for screen readers and as a tooltip: “4 subsessions: 1 needs you, 1 running, 1 queued, 1 done”.

Tapping the chip lists the subsessions inside the card: a dot, the title and one status line each, needs you first, then blocked, running, queued and done. A row opens that subtask's detail. At most five rows show; a last row, “Show all 12 in the task”, opens the task. Tapping the chip again folds the list.

On a phone the chip sits on the status row and is 44 px tall.

## A subtask that needs the owner

- The task moves to Needs you and its card carries the question, marked “A subsession asks:”.
- The Needs you count, the top alert and notifications include it, whatever the switch says.
- The card opens the task's detail. The question is at the top with its answer choices in a grid, Recommended as a badge and “Other…” as a tile. Nothing is typed in the card.
- The detail then lists every subsession with its status, and the task's history.
- With Show subtasks on, the question sits on the subtask's own card under its task, and the task card keeps the red chip. One question is always one card.
- After the last answer the task returns to the column of its own status.

## Motion

- The chip shows a pressed state at once. The list eases open and closed in about 200 ms and the chevron turns.
- Subtask cards fade in and out over about 250 ms when the switch flips, and the columns close the gap smoothly.
- An answered question confirms the choice, then fades from the card.
- Reduced motion turns these into instant changes.

## Command line

`tracker list` shows tasks only, with the count beside each task that has subtasks, and a last line saying how many subtasks are hidden and how to show them:

```
$ tracker list
[k3f8a2] Ship the Delta importer          NEEDS YOU     4 subsessions, 1 needs you
[p7m2c9] Rebuild the Atlas search page    IN PROGRESS   3 subsessions
[t5w4d1] Write the Birch onboarding       IN PROGRESS
11 open tasks. 11 subtasks hidden; show them with: tracker list --subtasks
```

`tracker list --json` keeps every item and adds the kind, so existing scripts see no fewer rows.

## Open choices

1. **Is the switch remembered?** Designed as off on every visit, which keeps “hidden by default” true. The other choice is to remember it per device.
2. **Does a parent link alone make a subtask?** Designed as no: who made the item decides, so an item the owner files under a task stays visible. The other choice is that any item with a parent is a subtask.
3. **Subtasks or runs in the number?** Designed as subtasks. The other choice counts every session run, retries included.

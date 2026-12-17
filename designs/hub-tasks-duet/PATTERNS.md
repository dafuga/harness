# Hub Tasks redesign — Claude Duet patterns (design review draft)

Tracker: q1snzk6qff. Step 1 of the brief: pattern list + design screenshots for
Daniel's OK before any build. No code changes in this step.

Screenshots status: `~/chief-of-staff/state/duet-ref/` is empty (checked
2026-12-18), so every Duet pattern below is from published descriptions of
Anthropic's Duet demo and writes **to confirm against screenshots** once
Daniel's captures arrive. Sources: Anthropic Duet product page/demo as
analysed at uxdesignerpro.com/claude-duet-product-design (Oct 2026) and
ai-primer.com's summary of Anthropic design lead Joel Lewenstein's
interface-redesign walkthrough (Oct 2026).

What changes vs today: Mac shows a five-lane kanban board
(`designs/hub-pages/TasksDesktop.html`) while iPhone shows one lane at a
time behind pills. The redesign uses one list, in the same order, at both
sizes. Extra Mac width adds a detail pane beside the list instead of
reshaping the list into lanes. Built surfaces reused: `HubHomeBoard`,
`HubHomeBoardCard`, `HubHomeBoardDetail`, `HubScopeSwitch` (Work /
Personal / Both), and the Done / Follow up actions in flight on pj28qg
(small, in shared components, so this redesign reuses them unchanged).

## Patterns

1. **Layout — one column, decisions first.** Duet surfaces a short morning
   digest that separates "in progress" from the smaller set that "needs
   you", then quiet monitoring after that. Hub Tasks: one scrolling list
   headed by a single status line (`3 need you · 5 in progress · 2
   blocked`), then sections in a fixed order — Needs you, Blocked, In
   progress, Up next, Done today — identical on iPhone and Mac. The Mac
   list column stays the same width and rows as the phone; a task's detail
   opens in a right-hand pane (the Claude right-pane pattern) instead of
   replacing the list. *To confirm against screenshots.*

2. **List rows — task is the core primitive.** Duet treats tasks as
   first-class cards for agent work, each showing its state without
   opening a chat. Hub row: project + waiting age, title, one-line reason
   ("waiting on a name", the open question, the next step), state chip,
   relative time at the right. Whole row opens the task. *To confirm
   against screenshots.*

3. **Cards — familiar fields, completed vs remaining.** Duet's demo cards
   keep recognisable fields (subject, status) and connect a finished step
   to the next unresolved dependency, so "done" never reads as "all done".
   Hub card keeps title / project / owner / state and, when a step
   finishes, says what finished and what remains next. Done rows stay
   visible, struck through, in a "Done today" section rather than
   disappearing. *To confirm against screenshots.*

4. **Actions — explicit labels, approval moment.** Duet waits before
   consequential steps and labels the button with its consequence ("Send
   this email", not "Continue"); decisions/delegation happen on swipeable
   cards. Hub: ordinary cards carry **Done** and **Follow up** (pj28qg);
   items already needing a decision keep their option buttons. Follow up
   names its consequence — it opens a panel where Daniel types the
   follow-up that starts a new session — because the Work/Personal lists
   are lists, not forms: no text box inside a card (design-patterns rule).
   On iPhone the same two actions sit behind the card swipe; on Mac they
   are visible buttons. Same labels both sizes. *To confirm against
   screenshots.*

5. **Spacing — quiet chrome, generous air.** Claude's redesign toned
   colours down, tightened pane relationships and redrew icons simpler
   and heavier with better sidebar spacing. Hub: keep the shared `--hx-*`
   tokens and component styles from `designs/hub-pages` (cards, rows,
   chips, buttons, sidebar, bottom tabs) unchanged; 16px phone gutter /
   32px Mac padding, 12px card gaps, 44px minimum touch targets.
   *To confirm against screenshots.*

6. **Type — small, legible hierarchy.** One system sans stack at the
   existing sizes: page 18px bold, section 15px, row title 14px, meta
   12px. Counts ride in the status line and section heads, not as extra
   panels. No new typeface. *To confirm against screenshots.*

7. **Colours — warm paper, one accent.** Duet/Claude use warm neutrals
   with a single accent and muted state colours. Hub keeps its approved
   palette (`#f2efe3` background, gold primary `#f3c33b`, soft state
   chips for needs-you / blocked / working). State is never colour alone:
   every chip also carries its words. *To confirm against screenshots.*

8. **Empty states — say what is not waiting.** Duet earns each
   interruption: routine updates stay quiet; only decisions surface. Hub:
   an empty section shows one quiet line ("Nothing waiting on you"); a
   fully clear list shows "All clear — nothing needs you." with the count
   line, and Done today still lists what finished. *To confirm against
   screenshots.*

9. **Navigation — same destinations, same words.** Mac sidebar and iPhone
   bottom tabs already list the same pages (Home, Tasks, Reminders,
   Agents, More/Projects…). The redesign keeps that pairing and adds the
   existing Work / Personal / Both scope switch at the top of the list on
   both sizes, so the two lists Daniel switches between look identical
   apart from their contents. *To confirm against screenshots.*

## Artboards in this folder

- `TasksPhone.html` (390×844) — list, Work selected: Needs you with
  Done/Follow up cards and one decision card, Blocked, In progress,
  Done today.
- `TasksDesktop.html` (1440×900) — the same list beside the sidebar.
- `TaskDetailPhone.html` (390×844) — task detail as bottom sheet with
  Done / Follow up.
- `TaskDetailDesktop.html` (1440×900) — same detail in a right pane.

PNGs rendered beside the HTML: `TasksPhone.png`, `TasksDesktop.png`,
`TaskDetailPhone.png`, `TaskDetailDesktop.png`.

Out of scope for this step: building the redesign, merging pj28qg, any
deploy. Next step after Daniel's OK: plan through the harness pipeline,
then build via `harness design -> plan -> build` per the Hub build rule.

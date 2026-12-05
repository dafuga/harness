# Build design rules: worked cases

The rules themselves are the `build-rules` guide (`harness info build-rules`,
`src/guides/development-tooling/buildRules.ts`). That guide is the only source; this page shows
how the rules settle the questions build batches stopped on between 4 and 5 December 2026, so a
session can find its own case by likeness. Rule names (`Colours 2`, `Spent 5`) are the labels the
guide prints.

## How a batch uses them

1. Find the first rule that fits and decide by it.
2. Write one line on the item: `decided by build-rules <rule>: <choice>; <evidence>`.
3. Send the integration owner one message with the page, part, crop id, pin commit, measured
   difference and the choice. It reports a decision; it does not ask for one.
4. Keep building every other part. Block only when nothing is left to build.

Two checker messages now name the rule: the palette refusal (`Colours`) and the failed-part
hand-off (`Reuse and Variants`, `Spent 8` or `Spent 2`).

## Colours and variants

| Case                                                                            | Rule                   | Decision                                                                                                                               |
| ------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Blockers: Rechecking badge outline `#e89a2c`, no light token                    | Colours 2, 3           | Named token `--hx-color-warning-line-strong`: role warning (needs attention), treatment solid border. Dark keeps `warning-line`.       |
| Vault: Approve border `#e2c262`                                                 | Colours 2, 3           | `--hx-color-primary-line-strong`. No question for Daniel: an existing role, a new treatment.                                           |
| Reminders: alert icon `#f2545b` against light error `#ad434b`                   | Colours 1              | It is the dark value of `--hx-color-error`: that token, no new one.                                                                    |
| Plans: border `#5a6674`, nearest `--hx-muted` `#56606a`                         | Colours 1, 2           | Refused means out of the gate's reach: not rounded. Send hex, part and use; the owner names a border treatment.                        |
| Lists `#228065`, Projects `#1fa06e` against success `#0c6645`; badge `#c9505a`  | Colours 2, 3           | If still refused: one message. Each gets a treatment under success or error (`fill`, `soft`, `ink`), named by use, never one per page. |
| Blockers: outlined text badge where `StatusBadge` warning has a dot, no outline | Variants 1, 2          | Same job and anatomy: `variant="outlined"` on `StatusBadge`, default unchanged. No second badge.                                       |
| Designs: three new `StatusBadge` states (waiting, approved, redraw requested)   | Variants 1, 2          | Three values of `tone`, named for the state's meaning.                                                                                 |
| Reminders: `StatusChip` alert look                                              | Variants 2             | `tone` with `info` as the unchanged default plus `alert`.                                                                              |
| Vault: red 77x44 Deny against neutral 69x40 `DenyButton`                        | Variants 1, 2, Reuse 6 | `tone="danger"` on `DenyButton`; the candidate must keep `onclick`.                                                                    |
| `LabeledIconButton`: yellow with no border against cream with a 1 px border     | Variants 1, 2          | `variant="filled"`; colours through tokens by Colours.                                                                                 |

## Reuse, new shared or page-specific

| Case                                                                               | Rule                | Decision                                                                                                      |
| ---------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------- |
| Scheduled: `FilterOptionButton` needs a count                                      | Reuse 3, 5          | One differing child is an optional piece: a `count` prop. Requested from its owner; Work list continues.      |
| Private Browsers: `TextInput` needs a leading lock                                 | Reuse 3, 5          | A `leading` slot. Not a new input.                                                                            |
| `CardFrame`: padding 16/20 (Settings), 22 (About), 22x24 and another ground (Spec) | Variants 1, 2, 4    | Root style rows only: `density` and `surface` props with named values. Past three props, split by the recipe. |
| Browser viewer: "Browser content frame" has the same crop as `CardFrame`           | Reuse 2             | One component: alias it with `harness plan shared add --alias`.                                               |
| Vault: `BrokerList` planned, `BrokerStatusList` built                              | Reuse 2             | Alias, as the build guide already shows.                                                                      |
| Agents: `PrimaryActionButton` passes tier 1 but lost the Invite callback           | Reuse 6             | Refused and reverted. Correct as done.                                                                        |
| Tracker pages: six failing shared parts owned by other pages                       | Reuse 7             | Send each owner the difference; build the rest. No rebuild in this batch.                                     |
| Sidebar at 765 lines, PageHeader at 706                                            | Variants 4          | Per-page content is data: the split recipe, under the file limit.                                             |
| `DateAndTimeList`, `TimeInput`, `RecommendedTag`: nobody owns them                 | Reuse 4, Variants 3 | General names (an input, a list, a tag): new-shared, owned by the first page that planned them.               |

## Both coder turns spent

| Case                                                                        | Rule       | Decision                                                                                              |
| --------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------- |
| Members Sidebar: a black 1208 px picture with no rail styles                | Spent 3    | Tester fault. Judge again once the tester loads the split styles; no coder turn, not a failed part.   |
| Tracker pages: 12 of 18 fails pass once the Desktop stylesheet is loaded    | Spent 3    | Tester fault. The 12 pass; nothing is rebuilt.                                                        |
| Sign In: a `PageHeader` "differs" with `.svelte-kit` missing                | Spent 3    | Host fault. Fix the checkout and judge again.                                                         |
| Group heading: foreground 18% against the 15% limit                         | Spent 4    | Visual row only: eye review, `--disputed` if it is still argued; too strict means adopt.              |
| Sort option: 115x26 against 101x26, text 32% heavier                        | Spent 3, 5 | Judge in the plan's font first. Still 14 px wide: a contract fault of that kind of part, one rebuild. |
| Chief of Staff thread: kind swap and a missing divider after 2 turns        | Spent 6    | A thread holds several kinds of control: split at the plan into children and a parent.                |
| Confirm dialog: the title drawn outside the shared `PageHeader`             | Spent 5    | If the frame was judged on the header's rows: contract fault, reported by kind.                       |
| Link list: 270x44 against 270x37, eye says real, twice                      | Spent 7    | Escalated by the automatic hand-off; the batch continues.                                             |
| 9 of the 11 hand-offs of the night of 4 December were "after 0 coder turns" | Spent 8    | Never coded: reuse, plan or host questions. They keep their retry and are not doctor work.            |

## Writes without a backend

| Case                                                                          | Rule        | Decision                                                                                      |
| ----------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------- |
| Designs: project selection, persisted creation and review status have no unit | Writes 2, 3 | Three named contracts on the page; each bound to a stub that returns not connected.           |
| Device Access: proof ran on synthetic approval calls                          | Writes 4    | Mock mode evidence with the MOCK badge. Reported as writes not connected, not as a live path. |
| Vault Deny and Approve buttons                                                | Writes 1    | `ondeny` and `onapprove` callback props. The buttons build and pass with no backend.          |

## Tie-breaks

| Case                                                                               | Rule      | Decision                                                                                       |
| ---------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------- |
| Designs badge 155 px approved, about 137 px in Nimbus Sans                         | Ties 3    | Host font. Judge both pictures in the plan's font; the component is not changed.               |
| Blockers badge 91x22 on the Mac, 81x22 on Linux                                    | Ties 3    | The same.                                                                                      |
| `part-page-header` test: macOS draws the title about 9% heavier                    | Ties 3, 4 | Antialiasing between computers: judged on the plan's computer, no coder turn.                  |
| Brief asks for literal px, weight and radius; the Hub style rule refuses literals  | Ties 2    | The design decides the value, the style rule its form: a token for each, by the colours route. |
| Tracker row: the plan says a trailing chevron, the picture shows a leading one     | Ties 5    | The picture wins; the row is reported as a plan fault.                                         |
| `CardFrame` pin has a 1 px border and 14 px padding; Settings draws none and 24 px | Ties 1    | Design wins: a variant. Neither the design nor the earlier page is bent.                       |
| Other Answer textarea: approved border, another focus halo and placeholder ink     | Ties 6    | Each approved design is right for its page: two variants.                                      |

## Left open by the rules

- A new colour role, a control the design does not draw, removing a shared component and spending
  past the budget still go to Daniel (Ties 8).
- A leaf component has no extend tool yet, so the one additive edit of Variants 3 is still made
  by the owner page's batch or assigned by the integration owner.
- The build sorts each failed part itself (`buildFailureSort.ts`) and records the action in the
  receipt: free rejudge, adopt, split request, variant request or escalation. A split is still
  asked for rather than made (the plan command splits parts under #947) and a variant is still
  requested rather than built (#907). "A repeated group together with its frame" (Spent 6) has no
  sign a script can read: only differing failed rows and two kinds of control ask for a split.

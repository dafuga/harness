# Built pages

Everything here came out of `harness build`, from the approved design pictures. It lives apart
from the hand-written Hub code. No old file was replaced or deleted; only `HubHome` and
`HubPersonalWorkspace` got a small wiring change (below).

- `pages/` holds each built page as a component (not a SvelteKit route).
- `components/<category>/` holds the parts those pages are made of.
- The engine renders component examples and states from `designs/built-states.json`.
  Each state uses its component's exported example or supplies explicit props. Use
  `contains` and `excludes` to check rendered markup. Keep state pictures separate.
  Unit contracts retain their ids in `specification/units/`.

From the repository root, run `harness plan page HubPages --target engine --no-publish`,
then `harness build page HubPages --target engine --no-publish` and `harness test HubPages`.
The test command checks the build revision and files before testing rendered states,
operation forwarding with an isolated transport, and real SSR and browser reads and
writes against temporary D1. It contacts no deployed Hub database.

## Reminders

`pages/HubRemindersPage.svelte` is shown at `/?page=reminders`, inside the normal Hub shell (nav
and tabs). It gets real data through a small hand-written adapter outside this folder:

- `components/projects-sessions/builtRemindersView.ts` maps the live reminders (Tracker reminders
  from the Mac, plus those in the personal workspace store), the scope and the time onto the page.
- `components/projects-sessions/HubBuiltReminders.svelte` renders the page and wires its buttons:
  Done and Snooze send the same messages as the Home reminder rows, a title opens the existing
  reminder detail dialog, and New reminder opens the existing New reminder dialog when a save
  action exists, or the Chief of Staff chat when it does not (the Hub web client has none).
- `HubHome.svelte` passes it to `HubPersonalWorkspace` as `pageOverrides.reminders`.

## Going back to the old page

There is no switch. To show the old Reminders page again, remove the `pageOverrides` line (and the
`builtReminders` snippet and its import) from `components/projects-sessions/HubHome.svelte`.
`HubPersonalWorkspace` then renders `HubCalendarPage` again, which is unchanged.

## Hand edits made inside this folder

The build output was kept as generated apart from these edits:

1. Moved from `src/routes/reminders/+page.svelte` and `src/components/<category>/` to here; the
   page and test imports were updated to the new paths.
2. `pages/HubRemindersPage.svelte`: the design's sample constants became props
   (`HubRemindersPage.types.ts`, new); the desktop and phone copies of each group were merged into
   one, since the rows are now the same; the fake phone tab bar was removed (the Hub shell has the
   real one); `.groups > div` became `.groups > :global(*)` so the merged groups keep `min-width: 0`.
3. `IconAction` and `NewReminderButton`: an optional `onclick`.
4. `ReminderRow`: optional `onOpen` (the title becomes a button), `onDone`, `onSnooze` and
   `showActions` (false hides Done and Snooze for reminders nothing can change).
5. `ReminderList`, `HubRemindersWorkReminders`, `HubRemindersPersonalReminders`: pass those row
   fields through; the two groups take an optional `emptyText` shown instead of an empty list.
6. `HubRemindersSummaryAndNewReminderAction`: an optional `onNewReminder`.
7. `ReminderList`: its `{#each}` got a key, which the Hub lint rules require.
8. Tests: the page test passes the design's sample values as props and checks the empty line
   instead of the removed phone tabs; two tests got type fixes (`attention-chip`, `personal-reminders`).
9. `@harness-uid` comments were added by `harness units uid-backfill`.

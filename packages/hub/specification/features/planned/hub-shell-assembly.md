---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Hub shell assembly and routing

## Overview

This feature mounts the approved `HubPagesShell` around the signed-in Hub pages and
maps plain routes to navigation. Assembly owns only the shell mount
(`packages/hub/src/routes/+layout.svelte` via `HubShellHost`) and the routing
adapter (`src/utils/projects-sessions/hubShellRoutes.ts`). Generated pages under
`src/built/` and factory steps under `output/built-factories/` belong to their
page workers and are never edited here.

Source of truth for routes, actions and fields is the command output in
`output/ember/HubPagesShell-2/ui-wiring.json` (target `HubPagesShell`, 17
bindings), read with the approved designs in `designs/hub-pages-shell/` and the
framed pages in `output/alignment/_framed/` (Agents, Home, NeedsYouAnswer,
Plans, ProjectDetail, Projects, Reminders, Scheduled, Settings, TaskDetail,
Tasks, Vault). No selector, route or step is hand-traced.

Plain routes: logo and Home to `/home`, then `/tasks`, `/reminders`,
`/agents`, `/projects`, `/scheduled`, `/plans`, `/settings`, `/vault`.
Shell actions go through factory ports only:
`HubPagesShellFactory` steps `handle-work-scope` (GET /api/hub-home),
`handle-personal-scope` (GET /api/hub-personal), `handle-account`
(GET /api/hub-home), `handle-chief-of-staff` (POST /api/hub-home/chat) and
`handle-more-phone` (local only). Shell fields load through
`load-account-identity-name-avatar` (GET /api/hub-home) and
`HubpersonalFactory/load-hub-personal` (GET /api/hub-personal).

## Acceptance Criteria

- The live UI is unchanged until the built shell component and its factories
  exist: the shell gate stays off, the layout renders page children with no
  wrapper, and the signed-in agent dock keeps its current routes.
- Existing signed-in flows keep working: `/` shows HubHome when signed in and
  the sign-in gate otherwise; `/reminders` and `/settings` keep their HubFrame
  and sign-in behaviour; the `?page=` Hub navigation inside Home is untouched.
- Real authentication is preserved: the shell never replaces the session gate,
  and populated account identity or Personal scope appears only after a loaded,
  authorized, validated field result. On error or unknown data the previous
  valid Work scope stays and no identity is invented.
- Exactly one nav item is active for a known plain route, including detail
  routes under Projects and Tasks; unknown, public, invite and handoff routes
  activate none and stay frameless.
- Focused adapter tests in `test/hub-shell/` pin the route table, pathname
  mapping, scope resolution and identity visibility against the wiring output.

## Future Enhancements

- Flip the shell gate on once the driver worker lands the built shell receipt,
  then pass route, action and field ports from the layout to the shell.
- Create the missing plain-route pages (`/tasks`, `/agents`, `/scheduled`,
  `/plans`, `/vault`, `/home`) with their page workers.

# Issue tracker: GitHub

Planning issues for this repo live in GitHub Issues on `dafuga/harness`. Use the `gh` CLI. Delivery work itself still runs through Tracker items and `tracker land`; issues hold planning maps and the tickets sessions pick up.

dcnuc3 has `gh` 2.46, which lacks `--parent` and `--blocked-by`, so the API forms below are the defaults.

## Conventions

- **Create**: `gh issue create --repo dafuga/harness --title "..." --body-file <file>`.
- **Read**: `gh issue view <n> --json number,title,body,labels,assignees`.
- **Database id** (needed by sub-issue and dependency calls): `gh api repos/dafuga/harness/issues/<n> --jq .id`.
- **Sub-issue**: `gh api --method POST repos/dafuga/harness/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>`.
- **Blocking**: native issue dependencies. `gh api --method POST repos/dafuga/harness/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`. If the API refuses, put `Blocked by: #<n>` at the top of the child body.
- **Open blockers**: `gh api repos/dafuga/harness/issues/<n> --jq .issue_dependencies_summary.blocked_by` (0 means startable).
- **Comment / close**: `gh issue comment <n> --body-file <file>`, then `gh issue close <n>`.

File issues only into `dafuga/harness`. Never file into `mattpocock/skills`.

## Wayfinding operations

Used by the `wayfinder` skill. The **map** is one issue; its **tickets** are sub-issues.

- **Map**: one issue labelled `wayfinder:map`, holding Destination, Notes, Decisions so far, Not yet specified and Out of scope.
- **Ticket**: a sub-issue of the map labelled `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling` or `wayfinder:task`. If sub-issues fail, list children in a task list on the map and start each child with `Part of #<map>`.
- **Blocking**: see **Blocking** above.
- **Frontier**: open sub-issues with no assignee, no claim comment and no open blocker, in map order; the first wins. The query below filters assignees and blockers; check the remaining candidates for a `claimed by tracker` comment.
  `gh api --paginate repos/dafuga/harness/issues/<map>/sub_issues --jq '.[] | select(.state == "open" and (.assignees | length) == 0 and .issue_dependencies_summary.blocked_by == 0) | "#\(.number) \(.title)"'`
- **Claim**: before any other work, comment `claimed by tracker <item>` on the ticket. The bot accounts cannot assign issues, so the comment is the claim; the frontier query must also skip tickets with a claim comment.
- **Resolve**: comment the answer, close the ticket, then append a one-line gist and link to the map's Decisions so far.

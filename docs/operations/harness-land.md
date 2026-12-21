# Harness Land

`harness land <PR> [--item <tracker-id>] [--skip-tests]` is the single landing path for Harness pull requests (and `tracker land <id> <PR>` delegates to the same implementation).

## Flow

1. Fetch the PR head into an isolated clean worktree and rebase onto the target base branch if needed.
2. Compute affected units since the base branch's last tested commit using the `harness test units` Russian-doll dependency graph.
3. Run `harness test units` for only those affected units (sharing across warm Mac + NUC pools when visual units are affected and `unit-peer.json` is configured).
4. If green (or `--skip-tests`, which records `tests skipped by <who>`), push any rebase with `--force-with-lease` and squash-merge with `--match-head-commit`, retrying on base movement by re-testing only the new delta.
5. Record tests run, elapsed time, result, and merge SHA on the tracker item and advance the base branch's last tested commit on tested green merges. On red, post the failing units and diff to the tracker item without merging.

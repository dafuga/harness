# Harness Coordinator Context Discipline

Use this slim skill for module pipeline coordinators and multi-step orchestration runs. Do **not** read the full `.codex/skills/harness/SKILL.md` unless you are directly editing UI, layouts, or generators.

## Context and Handoff

- Your context window depends on your model. Hand off with a checkpoint note when most of what's loaded no longer matters for the next step, or at 80,000 active context tokens as a backstop. Re-reading a large stale context each turn is the main token cost; don't paste full logs or transcripts.
- To hand off, run `tracker note <id> "stopped: watchdog context handoff; resume from: <worktree, branch, completed work, pending checks, next step>"`, leave the item `in_progress`, and exit/pause cleanly. Tracker launches a fresh session with the same model.

## Keep Context Small

1. **Prefer `grep -n`, `head` and `tail` for large files** and read them in bounded line ranges.
2. **Never paste raw logs, diffs, or pane dumps** into chat or tracker notes. Summarize counts, file paths, and failing assertion names only.
3. **Do the work yourself unless the piece is independent and can run in parallel, would push your context past ~40k, or needs a browser sandbox.** Then delegate it to a module job or focused subagent.
4. **Keep state in concise tracker notes, not chat history.** Do not re-read whole item histories, `--json` dumps, or prior session transcripts.

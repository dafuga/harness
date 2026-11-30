# Harness Coordinator Context Discipline

Use this slim skill for module pipeline coordinators and multi-step orchestration runs. Do **not** read the full `.codex/skills/harness/SKILL.md` unless you are directly editing UI, layouts, or generators.

## Context Cap and Checkpoint Handoff

- **Soft cap: 80,000 active context tokens.** When approaching 80,000 tokens, save a concise checkpoint note with `tracker note <id> "stopped: watchdog context handoff; resume from: <worktree, branch, completed work, pending checks, next step>"`, leave the item `in_progress`, and exit/pause cleanly. Tracker launches a fresh session with the same model.
- **Hard stop: 120,000 active context tokens** for non-interactive Gemini (`agy --print`) runs. The watchdog will record a checkpoint and close the session for fresh relaunch.

## Keep Context Small

1. **Tail/grep, never `cat`:** Use `grep -n`, `head`, `tail`, and bounded line ranges. Aim for `<8,000` characters per tool result.
2. **Never paste raw logs, diffs, or pane dumps** into chat or tracker notes. Summarize counts, file paths, and failing assertion names only.
3. **Delegate heavy reading and verification to module jobs** (or focused subagents) so coordinator context holds only task status and decisions.
4. **Keep state in concise tracker notes, not chat history.** Do not re-read whole item histories, `--json` dumps, or prior session transcripts.

## Model and Effort

- Keep coordinators on **Gemini 4 Neon `medium`** (the default). Use Neon `high` only after Daniel records approval on that Tracker item. After a medium failure, follow Tracker’s current retry route.
- Use **Hydrogen** or `low` effort for mechanical steps (status checks, simple formatting, log summaries) where quality holds.

- Run module builds and repairs as `--kind module-job` on Haiku 5.5. Run contract writing, repairs and a separate independent review as `--kind contract` on Sonnet 5.5. Use the Claude-capable NUC for this work when it is available and the repository is approved there.
- After Sonnet reviews the contracts, compute SHA-256 of each stable repository-relative contract path. Treat the first eight hex digits as an unsigned integer and sample when it is divisible by 10. Keep the same sample on reruns and record which paths were picked in the parent item's notes. Queue one extra read-only Opus 5.5 review of the selected paths as `--kind contract-sample`. Attach the exact reviewed revision and paths, and have it flag any discrepancies to Daniel.

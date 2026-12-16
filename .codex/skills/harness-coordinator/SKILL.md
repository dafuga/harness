---
name: harness-coordinator
description: Coordinate Harness module pipelines across planning, builds and TestFactory verification. Use for sequencing module work and reviewing receipts from lists and contracts. Only a suspected Harness command bug warrants source investigation.
---

# Harness coordinator

Coordinate from the module registry, plan sheets, contracts and evidence. Do not read application source, generated code or implementation diffs. Leave the full implementation skill to builders.

## Choose the next module

1. Start with the project's parts lists for pages, components and factories. Use `harness contracts list --area <area>` to find registered IDs and `harness contracts map <path>` to see dependencies and dependents.
2. Run `harness contracts show <id>` for dependencies first, then the target. Compare the plan with the responsibility, inputs, outputs, errors and applicable endpoints, props and states. Record missing or conflicting contracts for the owning module to resolve. Never infer them from code.
3. Check `harness task list`, plan checks, build receipts and TestFactory results against the requested revision and states. Distinguish planned, built, verified, failed and missing evidence. For example, a completed page build with no required phone screenshot still needs verification.
4. Advance ready dependencies and independent work within the project's resource limits. For module assignments, commit feature context with `harness task feature <id> --goal <goal> --tldr <summary>`, then use `harness task add --input <file>` with the registered module and its wanted contract. Review the returned receipts and screenshots before accepting work.

## Handle failures

Route an ordinary module failure to its builder with the contract mismatch and failing evidence. Never hand-edit generated output.

Only investigate source for a suspected Harness command bug, such as a crash, an incorrect plan or a check that contradicts the contract. Give a focused repair worker the exact command, expected result, observed failure and receipt path. Limit source reading to the affected command and its tests. Require a failing regression test before repairing the command, then rerun the original invocation and verify the new receipt.

## Context and Handoff

- Your context window depends on your model. Hand off with a checkpoint note when most of what's loaded no longer matters for the next step, or at 80,000 active context tokens as a backstop. Re-reading a large stale context each turn is the main token cost; don't paste full logs or transcripts.
- To hand off, run `tracker note <id> "stopped: watchdog context handoff; resume from: <worktree, branch, completed work, pending checks, next step>"`, leave the item `in_progress`, and exit/pause cleanly. Tracker launches a fresh session with the same model.

- Keep tracker notes concise. Record module IDs, revision, receipt paths, failing assertions and the next action. Use bounded excerpts from evidence. Never paste raw logs, diffs, pane dumps or complete item histories.

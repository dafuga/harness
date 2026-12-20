---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Hub Tasks

## Overview

Web, Mac and iPhone show the same authorized tasks and selected detail. A change stays visible as pending until Tracker confirms it.

## Acceptance Criteria

- Filter board and detail together. A filtered-out selection never reveals its content.
- Match receipts by operation ID. A queued, refused or unrelated result cannot confirm a change.
- Preserve the prior task on refusal and explain the failure. Retry polling without resending a mutation.
- Never show sample tasks when the source is missing.
- On phone and tablet, keep New task, notifications, chat, feedback and Agents independently reachable without a second navigation bar.
- Keep the board free of a standing entry field. Offer New task above the board for a writable private list or selected Work project.
- Put open private tasks in To do. Show Reopen for a completed private task, even when that is its only action. Never send a private task to the shared reply channel.

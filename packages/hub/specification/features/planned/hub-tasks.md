---
status: planned
shippedIn: null
---

# Feature: Hub Tasks

## Overview

Web, Mac and iPhone show the same authorized tasks and selected detail. A change stays visible as pending until Tracker confirms it.

## Acceptance Criteria

- Filter board and detail together. A filtered-out selection never reveals its content.
- Match receipts by operation ID. A queued, refused or unrelated result cannot confirm a change.
- Preserve the prior task on refusal and explain the failure. Retry polling without resending a mutation.
- Never show sample tasks when the source is missing.

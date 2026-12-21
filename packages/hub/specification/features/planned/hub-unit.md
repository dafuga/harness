---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Hub unit checks

## Overview

A contributor can test one Hub page, component or factory from its registered identity.

## Acceptance Criteria

- Every Hub contract has a stable, individually selectable unit.
- A browser check opens a fixture-backed route and verifies that the requested part renders.
- Missing implementations, missing selectors and failed checks remain visible in the result.
- Factory units run the offline judge and their own registered tests.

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
- Page plans list the actual server factory for each permitted operation, including project reads and shared gateway routes. A more specific route takes priority over a catch-all.
- The shared engine checks the Hub page policies against the built application, including anonymous and authenticated server rendering, forbidden operations and an isolated database write. A missing build or stale plan fails the run.
- Retire duplicate page and component tests when engine checks cover their behavior. Retain independent access, data, money and release safety checks.

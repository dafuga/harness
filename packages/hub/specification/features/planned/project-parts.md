---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Project parts

## Overview

The authenticated project API serves repository membership and Explorer data for the selected project and commit. Shared navigation and local preview belong to the parent ticket.

## Acceptance Criteria

- Only the session actor can list accessible repositories, grant membership or accept their own invitation. Revocation immediately removes read access.
- Reject ambiguous or mismatched revisions and unowned source paths. Serve verified screenshots only for the selected entity, version and digest.
- Preserve measured size and show Not measured when performance is unavailable. Never substitute the working tree for a missing snapshot.

## Verification

Use the Hub controller with local collaboration and Git fixtures. A focused run costs USD 0 and should take under one minute.

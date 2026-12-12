---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Hub Vault inbox

People with Vault access can see which agent needs an app, review its task and
return Home. Approval stays on the paired phone. Keep the existing Inbox.

## Access and data

- Keep Vault in the sidebar and phone More menu only for hosts that provide it.
  Preserve the pending badge, focus refresh, native launcher and error feedback.
  Never create rows from a count or treat a missing data source as an empty list.
- The current native bridge permits opening Vault and reading a count. It keeps
  requests and entries off the page. Preserve that boundary. Only an authorized
  host presentation can supply display labels and a review action. Never forward
  raw requests, identities, account names, values, secrets or access tokens.
- Show a clear loading, unavailable, error or empty state as appropriate. Show
  separate Pending and History views. History reflects actual outcomes. It has
  no pending action. A request that has expired or settled cannot be reviewed
  as pending. Do not expose an approval control or change permissions.

## Interaction and visual checks

- Open Vault from navigation, select each tab by keyboard, return to Pending,
  review the intended request, then go Back to Home. Check selection and focus.
  Review names identify the agent and task. Review alone never grants access.
- Compare the synthetic four-request fixture against sheet 09 of qyfwza at
  revision `bf5e1a762acddfdc9d3002e5c715307229f07637`. The Vault sheet SHA-256
  is `5cac806d23e277c47e456db9373bf483f3f6a057a859f637b5516ffcb4952075`.
  Use a different data set to check that labels, counts and actions follow data.
- Check four 271 px square cards with 20 px gaps at 1440 × 900. At 768 × 1024
  check two columns of 280 px cards with 16 px gaps. At 390 × 844 check two
  columns of 169 px cards with 12 px gaps and full-width tab controls.
- Only the leading pending card gets the accent. Keep phone guidance visible,
  targets at least 44 px high and the shared chat overlay clear of controls.
  Check long labels, reduced motion, narrow widths, light and dark themes.
  Verify no forms, unexpected browser errors or horizontal scrolling.
- Check absent access, zero and multiple requests, unavailable history, review
  failure and refresh after a state change. Keep screenshots synthetic. Capture
  each viewport from the tested revision with timing and renderer memory.

## Delivery

The design decision covers the sheet only. Require a saved Vault factory plan
and its separate review before the factory build. Verify actual source changes,
tests and screenshots before landing. No deployment or installed-device claim.

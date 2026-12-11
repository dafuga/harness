---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Vault Request Review Dialog

Tracker item `g7d1qb` (plan). Related: `bcx64s` (vault requests in the Harness app), `e5ccnb` (iOS custody and approval), `b9e3w0` (broker in Harness).

## Overview

When a session asks for a vault login, its request waits in the broker as `pending` until the owner approves it. Today that review happens only on Harness iOS, with Face ID. This plan adds a `VaultRequestReviewDialog` to the Harness desktop app. It shows one pending request in full so the owner can read what they are approving, and it hands the approval to the phone. The dialog never signs an approval itself.

## Decisions this plan takes

1. **The dialog reviews; the phone approves.** The approval proof is an Ed25519/P-256 signature from the enrolled device (`CB-DEVICE-V2`, Face ID). A desktop browser has no enrolled key, so the dialog has no Approve button that changes broker state. Its primary action is **Open in Harness iOS**, which opens the Vault inbox at that request ID. Deny is proposed for the dialog too; the broker deny route still needs confirming (see decision 5).
2. **Show only what the phone shows.** The dialog reads the same fields the iOS approval screen shows (spec `harness-credential-vault.md`, "Review in Harness iOS"). It must not show a secret, an OTP, a runner key, a receipt, or the `reason` free text. The `vaultAuditFields` projection is the reference: identifiers, site, action, method, mode, host, recipe digest.
3. **Recipe digest shown as the phone shows it.** First 16 hex digits, grouped in fours, plus site, recipe revision and review date. A changed digest or runner fingerprint means the dialog must say the request is a different scope from the one previously approved, not reuse the old proof.
4. **No new state.** The dialog reads the broker's existing `VaultRequestStatus` values (`pending`, `approved`, `denied`, `delivered`, `expired`, `canceled`). It does not add statuses. Only `pending` shows actions; every other status is a quiet read-only line.
5. **Open question for Daniel (not decided here):** whether the desktop may deny directly, or deny must also be on the phone. The plan assumes deny is allowed on desktop because it releases nothing. Confirm before implementation.

## Fields

| Field                 | Source                               | Shown as                                      |
| --------------------- | ------------------------------------ | --------------------------------------------- |
| Requester session     | `input.session`                      | Name, muted id                                |
| Tracker item          | `input.item`                         | Link to item                                  |
| Project / environment | `input.project`, `input.environment` | Chips                                         |
| Host                  | `input.host`                         | Text                                          |
| Site and action       | `input.site`, `input.action`         | Title line                                    |
| Account alias         | `input.account`                      | Text                                          |
| Method                | `input.method`                       | Text (`api-token`, `oauth-device`, `browser`) |
| Mode                  | `input.mode`                         | `read` or `write`, write visually marked      |
| Lease length          | `input.leaseMs`                      | Minutes                                       |
| Recipe                | `input.recipe`                       | Digest group, revision, review date           |
| Origins               | `input.origins`                      | List, one per row                             |
| Expiry                | `expiresAt`                          | Countdown, muted when expired                 |
| Runner fingerprint    | `runnerFingerprint`                  | Muted, last 8 chars only                      |

Absent values render as muted "not recorded", never red.

## States

Each state gets a standard Playwright test and a screenshot at desktop, tablet and phone widths.

1. **Pending, approvable** — all fields, primary **Open in Harness iOS**, secondary **Deny**.
2. **Pending, expiring** — under 2 min left; countdown in the status line.
3. **Expired** — no actions; expiry line.
4. **Approved (awaiting delivery)** — read-only; "Approved on iPhone" line.
5. **Delivered / canceled / denied** — read-only terminal line.
6. **Digest or scope changed since approval** — notice that a fresh approval is needed; primary action stays Open in Harness iOS.
7. **Broker unreachable** — status line only; no actions.

## Layout and components

- Shared **Modal** containing the dialog. No inline form; the dialog has no text input.
- Title row: site and action. Below it, one DataTable-style **DetailList** of the fields above.
- Actions in one row above the content: one filled primary, Deny as secondary.
- Shared **Notice** for the scope-change state and **EmptyState** for "no pending request".
- Shared status component for the request status; no inline status markup.
- Touch targets at least 44px; no horizontal overflow at 390px.

## Design canvas (required before code)

Per the repo's UI rules, the screen is designed first. Artboards live in `designs/vault-request-review/`, one per state above at desktop, tablet and phone widths, rendered with `harness design render` and reviewed before any component is written. This plan does not produce them; they are the first step of implementation.

## Acceptance

- The dialog never calls an approve endpoint and never sends a proof.
- Denied or expired requests show no active action.
- Fields match the source request; a test asserts that `reason`, runner key and receipt are absent from the rendered DOM.
- Scope-change state is shown when the digest or fingerprint differs from the approved proof.
- Browser flow runs with no unexpected `console.error` or `pageerror`.
- Screenshots at desktop, tablet and phone for every state, inspected before handoff.

## Out of scope

- Approving on desktop (needs an enrolled device key; see decision 1).
- Remote push and APNs (`VAULT_APNS`).
- Real-site recipes (phase 5).

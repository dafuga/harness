---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: Cloud grants

## Overview

A fresh Duet computer receives a single node-scoped Tracker lease after phone approval.
The phone holds the biometric signing key. Hub pins its public point. The requester keeps
its ephemeral ECDH private key. No operator transfers credentials to Duet.

## Acceptance Criteria

- The phone lists pending and active requests, checks a six-digit comparison code and
  signs approval, denial or revocation. Pairing closes after five minutes.
- Only one current claude-cloud computer may redeem. The encrypted reply opens once
  with the requesting key. Tracker verifies the live lease on each new sync request.
- Expiry after 24 hours or phone revocation rejects further sync. A new computer
  uses a different key. Host effects and automatic launches stay off.
- Synthetic SQLite, Web Crypto and CLI tests exercise the protocol before real pairing.
  See docs/operations/tracker-duet.md for the release and device evidence gates.

## Independent approvals

- A device may list only public pairing fields. Only the phone can sign a decision.
- Confirm a decision only for the matching single-use database write while both deadlines remain open.
- A cloud approval cannot authorize a private browser action. Require the live native owner and a route-specific broker proof. Keep signature verification and nonce consumption at the broker.
- Forward only known browser destinations and return only expected receipt fields. Refuse redirects, malformed receipts and expired offers.

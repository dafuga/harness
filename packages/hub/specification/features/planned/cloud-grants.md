# Feature: Cloud grants

## Overview

Run `bun scripts/cloud-auth.ts https://<hub> -- <worker> [args...]` in a private terminal.
The child gets HARNESS_CLOUD_LEASE_FILE, a temporary JSON file. Never log bodies or credentials.
Configure HARNESS_CLOUD_PHONE_KEY with Daniel's dedicated Face ID protected P-256 public
key (base64url uncompressed X9.63). Provision separately per environment. Absent key disables access.
The phone must enforce biometric use of the signing key. Hub verifies the device signature.

## Acceptance Criteria

- POST JSON under /api/cloud-grants/. request accepts only optional hours (1–8, default 4).
  Show code locally. Only status with id and pollToken can collect the bearer once within five minutes.
- Enter the code on the phone. Sign UTF-8 JSON arrays with ES256 (raw r||s, unpadded base64url).
  inspect signs ["cloud-grants-v1","inspect",code]. Display returned code, repository,
  scope and absolute expiresAt (Unix ms). approve and deny sign
  ["cloud-grants-v1",action,id,code,repository,scope,expiresAt]. Send the named fields
  plus signature. Save id for revoke, which signs ["cloud-grants-v1","revoke",id].
- Workers send Authorization Bearer to verify with repository and action. Every protected
  handler must call authorizeCloudWorker with its own required action and target on each call.
  No cached decisions. Only Tracker reads, updates and PR creation for dafuga/harness.
- Synthetic SQLite and device fixtures cover bad signatures, wrong code, races, expiration,
  denial, permission escalation, revocation and private file cleanup. Protocol owners refresh
  fixtures with wire changes. No paid providers. Live rehearsal belongs to #2129.

## Future Enhancements

Separate tickets own phone UI, queue operations and GitHub token issuance.

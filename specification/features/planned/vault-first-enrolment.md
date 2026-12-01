---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: First-time Vault Enrolment Without a QR Scan

## Overview

A fresh Harness iPhone (a new phone, or one where the old Credential Vault app is gone) can become a credential broker approver without a camera scan. **Move from Credential Vault** covers only a phone that still has the old app. This is a design. No code ships until the two decisions below are made.

## What exists today

- The iPhone accepts a `vault-pair:v2:` offer from the `HARNESS_VAULT_PAIR_OFFER` launch variable and shows the same review and Face ID step as a scan. Nothing on the Mac sends it.
- The offer is a five-minute bearer value. It must not appear in a process argument list, a log, a screen or a tracker note.
- The broker accepts a further approver when its device ID and signing key are new. It refuses a known ID with a different key. A fresh phone uses `harness-iphone`; the moved phone uses `daniel-iphone-mac`.
- `vault pair` saves a `credential-broker.pair.v1` Keychain record before it installs the pin. The save refuses an existing record for the same origin, so a second pairing stops there. The broker repository only writes this record; its instructions say to review it before replacing it.
- Sealed account enrolment, the channel the tracker note suggested, has Swift and TypeScript parts on main but no app runs it. It waits on `1yw97w` and `zgfvhk`.

## Decision 1: how the offer reaches the phone

### A. Trusted Mac file transfer (recommended)

1. `vault pair --send-to <iPhone>` creates the offer as today and writes it to a mode-0600 file in a new mode-0700 temporary directory.
2. It copies the file into the Harness app data container with `devicectl device copy to --domain-type appDataContainer`. Arguments hold only paths and the device ID. The command removes the local file on success, failure and cancellation.
3. It launches Harness with no offer in its arguments or environment, and prints no offer.
4. Harness reads the file when it becomes active, deletes it before parsing, and opens the existing review. A missing, oversized, malformed or expired offer pairs nothing.
5. A handed-over offer is accepted only for the built-in broker origins (`https://cb-mac.novaylo.com` and `https://cb.novaylo.com`). Any other origin is refused. Daniel still checks the origin and approves with Face ID.
6. The launch-variable path is removed, so there is one handover channel.

Only a Mac the iPhone already trusts for development can write the file. That is the same Mac that installs Harness. Any process running as Daniel on that Mac has the same ability, which is why step 5 limits where an offer can point. This works for development-signed installs only, not TestFlight or the App Store. The first release covers the primary Mac broker only; an offer from the box would first have to reach the Mac over SSH standard input.

Not yet proven: that the copy works against the installed Harness signature on a physical iPhone. That check, with a dummy file, is the first build step. If it fails, stop and reopen this decision.

### B. Sealed account mailbox

The Mac seals the offer to the phone's enrolled device key and posts it to the Hub; the phone fetches it. This needs no cable or development trust.

Sealing alone is not enough. The sealed format (HPKE base mode) does not identify the sender, and the Hub knows every device's public key, so it could seal its own offer that points to a hostile broker. The Mac must also sign the offer with its device-chain signing key, bound to the recipient, origin and expiry. The phone must verify an active admin device in its pinned chain before showing the review.

This cannot start until sealed enrolment is live on both devices.

## Decision 2: what happens to the previous phone

### Replace, with a backup (recommended)

`vault pair --replace <old device ID>` names the approver being retired.

1. Check that the named approver exists before creating an offer.
2. After the phone submits, keep the old Keychain record under a timestamped backup account and keep a copy of `devices.json`.
3. In one locked write, remove the old pin and add the new one. Reload the pins.
4. Save the new record under the origin. If any step fails, restore the old record and pins. Cancellation or expiry before step 2 changes nothing.
5. `vault pair --restore <backup>` returns the previous pin and record, and removes the new pin.

A lost or retired phone loses approval authority at once, and the broker keeps one approver, as today.

### Add alongside

The old pin stays. The new record is saved under origin and device ID, and the new phone needs a unique ID. Both phones can approve. A lost phone keeps authority until someone removes its pin, so this also needs a revoke command.

## Limits

- Enrolment does not move saved logins. Restoring them to the new phone is a separate step and is not part of this work.
- A broker with no approver keeps `allowUnpaired` first enrolment as today; `--replace` is refused there.
- Push on a new request is separate work (`0wn8nf`).

## Mock mode and proof

A real end-to-end run costs nothing but takes about five minutes with Daniel's iPhone and Face ID, so the mock comes first.

- The sender takes a `devicectl` adapter. The fake records arguments, environment, output and file modes. Tests use a synthetic offer and a temporary broker with synthetic keys, and prove the offer appears in none of the recorded values.
- The simulator extends `--pairing-fixture`: it places a synthetic file in the app container and shows the MOCK label. The fixture is compiled only into debug simulator builds; a test proves a release build lacks it.
- Cover: success, expiry, malformed file, unlisted origin, file deleted on every path, copy failure, replace rollback, restore, and an unknown `--replace` ID.
- Real release check, only after approval: enrol the physical iPhone once, approve one synthetic request, then read back the approver IDs (never keys or the offer).

## Rollout

The broker change replaces a release on the live Primary Mac broker. That install, and any run against the live pin or Keychain record, needs Daniel's approval. Keep the previous release, `devices.json` copy and record backup for rollback.

## Build order

1. Dummy-file copy check on the physical iPhone.
2. Mock `devicectl` adapter and simulator fixture, with failing tests.
3. `credential-broker`: sender, replace and restore.
4. Harness iOS: file intake and origin limit; remove the launch variable.
5. Approved rollout and the real release check.

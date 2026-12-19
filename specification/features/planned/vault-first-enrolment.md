---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Feature: First-time Vault Enrolment Without a QR Scan

## Overview

A fresh Harness iPhone (a new phone, or one where the old Credential Vault app is gone) can become a credential broker approver without a camera scan. **Move from Credential Vault** covers only a phone that still has the old app. Decided 1 December 2026 (`np4vb`): the trusted Mac sends the invite, and the new phone replaces the old one with a backup that can be restored. The iPhone file intake is built. The Mac sender, replace and restore are in draft `credential-broker` PR #21. Nothing has been rolled out.

## Rules

- No QR scan or manual pairing step.
- Daniel's only action is one Face ID approval on the new phone. Daniel is not asked to check a computer address, name a device or choose where anything runs. The Mac and iPhone verify the broker themselves.
- Invite delivery sits behind one `VaultInviteTransport` interface, so device approval through Google sign-in can replace the file transfer later.

## What exists today

- The iPhone takes the invite file when Harness becomes active, whether or not the Vault is open, then starts Face ID. The launch-variable handover is gone.
- The offer is a five-minute bearer value. It must not appear in a process argument list, a log, a screen or a tracker note.
- On the live broker nothing sends an invite yet. The broker accepts a further approver when its device ID and signing key are new, and refuses a known ID with a different key.
- A fresh phone is `harness-iphone-<12 hex characters of the origin digest>`, the same ID for any fresh phone. The moved phone uses `daniel-iphone-mac`. The broker replacement handles a repeated ID.
- `vault pair` saves a `credential-broker.pair.v1` Keychain record before it installs the pin. The save refuses an existing record for the same origin, so a second pairing stops there without the replacement below.
- Sealed account enrolment, the channel the tracker note suggested, has Swift and TypeScript parts on main but no app runs it. It waits on `1yw97w` and `zgfvhk`.

## Invite delivery: trusted Mac file transfer

1. `vault pair --send-to <iPhone>` creates the offer as today and writes it to a mode-0600 file in a new mode-0700 temporary directory.
2. It copies the file into the Harness app data container with `devicectl device copy to --domain-type appDataContainer`. Arguments hold only paths and the device ID. The command removes the local file on success, failure and cancellation.
3. It launches Harness with no offer in its arguments or environment, and prints no offer.
4. Harness reads the file when it becomes active and deletes it before parsing. A missing, oversized, malformed or expired offer pairs nothing.
5. A handed-over offer is accepted only for the built-in broker origins (`https://cb-mac.novaylo.com` and `https://cb.novaylo.com`); any other origin is refused without a prompt. For an accepted offer, Face ID starts directly, with no address to check or button to press first. Cancelling pairs nothing.
6. The launch-variable path is removed, so there is one handover channel.

Only a Mac the iPhone already trusts for development can write the file. That is the same Mac that installs Harness. Any process running as Daniel on that Mac has the same ability, which is why step 5 limits where an offer can point. This works for development-signed installs only, not TestFlight or the App Store. The first release covers the primary Mac broker only; an offer from the box would first have to reach the Mac over SSH standard input.

Checked 1 December 2026, 15:11 Lisbon: `devicectl` copied a 27-byte dummy file into the installed `com.dafuga.harness` container on a physical iPhone, and the listing showed it with mode 0600. Not yet proven: the installed app reading a copied invite on that phone.

## Later transport: sealed account mailbox

When sealed enrolment is live (`1yw97w`, `zgfvhk`), it becomes the transport behind the same interface. The Mac seals the offer to the phone's enrolled device key and posts it to the Hub.

Sealing alone is not enough. The sealed format (HPKE base mode) does not identify the sender, and the Hub knows every device's public key, so it could seal its own offer that points to a hostile broker. The Mac must also sign the offer with its device-chain signing key, bound to the recipient, origin and expiry. The phone must verify an active admin device in its pinned chain before using it.

## Previous phone: replace, with a backup

When the broker has exactly one approver, `vault pair --send-to` retires that one. With more than one, it refuses unless `--replace <device ID>` names one; whoever runs the command resolves this, not Daniel.

1. Check that the approver to retire exists before creating an offer.
2. After the phone submits, keep a copy of `devices.json`. In one locked write, remove the old pin and add the new one, recording when the new decision key was enrolled. Reload the pins.
3. Add the new Keychain record under `<origin>#<backup>`, after the pins. The previous record is never read, renamed or overwritten; no code reads either record. If any step fails, restore the old pins. Cancellation or expiry before step 2 changes nothing.
4. `vault pair --restore <backup>` returns the previous pin and removes the new one. It changes no Keychain item.

A rename was tried first and dropped. On 1 December 2026, a synthetic item made by `main`'s older helper could not be renamed by the new one: macOS opened a permission dialog, even with prompts switched off. Stopping that test was followed by a `securityd` crash and a stalled Keychain on the primary Mac. Do not repeat that test on a working Mac. The add-only helper is unit tested but has not yet run against a real Keychain, so check that before rollout in a disposable macOS account.

A lost or retired phone loses approval authority at once, and the broker keeps one approver, as today. Replacement never deletes or overwrites the broker's stored Vault backups.

## Which key approves what

This must agree with `qt1rdb` (Face ID decision key) and `rb1qbj` (offline recovery key), both in progress; their final shapes are not confirmed.

- Enrolment: no earlier phone key signs it. Its authority is the Mac's one-time offer, delivered by the trusted transport, plus Face ID on the new phone.
- Signing key: signs requests today. After `qt1rdb`, it only polls.
- Decision key (`qt1rdb`): approves or denies every request. Whichever change lands second must add its public half to the sealed pairing bundle and the broker pin. Replacement then swaps both keys in the same write.
- Offline recovery key (`rb1qbj`): restores Vault contents only. It neither approves requests nor enrols a phone. It is separate from the `recoveryKey` field in today's pairing bundle.

## Limits

- Enrolment does not move saved logins. Restoring them to the new phone is a separate step and is not part of this work.
- A broker with no approver keeps `allowUnpaired` first enrolment as today, and nothing is replaced; `--replace` is refused there.
- Push on a new request is separate work (`0wn8nf`).

## Mock mode and proof

A real end-to-end run costs nothing but takes about five minutes with Daniel's iPhone and Face ID, so the mock comes first.

- The sender takes a `devicectl` adapter. The fake records arguments, environment, output and file modes. Tests use a synthetic offer and a temporary broker with synthetic keys, and prove the offer appears in none of the recorded values.
- The simulator takes `--vault-ui-test --pairing-fixture --vault-invite-fixture`: it places a synthetic file in the app container, pairs without network and shows the MOCK label. The fixture is compiled only into debug simulator builds; `test/credential-vault-ios-handoff.e2e.test.ts` proves a release build lacks it.
- Cover: success, expiry, malformed file, unlisted origin, Face ID cancellation, more than one approver, backups left intact, file deleted on every path, copy failure, replace rollback, restore, and an unknown `--replace` ID.
- Real release check, only after approval: enrol the physical iPhone once, approve one synthetic request, then read back the approver IDs (never keys or the offer).

## Rollout

The broker change replaces a release on the live Primary Mac broker. That install, and any run against the live pin or Keychain record, needs Daniel's approval. Keep the previous release, `devices.json` copy and record backup for rollback.

## Build order

1. Done: dummy-file copy check on the physical iPhone.
2. Done: mock `devicectl` adapter (broker PR #21) and simulator fixture, with failing tests.
3. In review: `credential-broker` sender, replace and restore (draft PR #21), rebased onto the broker with the decision key and versioned backups.
4. Done: Harness iOS file intake and origin limit; launch variable removed.
5. Approved rollout and the real release check. It follows the `qt1rdb` cutover, and PR #21 must match what is then live.

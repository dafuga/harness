---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Cross-user E2E encrypted sharing

Shared foundation for Harness users to collaborate across accounts and Harness versions with
end-to-end encryption. Servers and relays hold only ciphertext and minimal routing metadata.
Tracker item `yh3h0t`; it serves `1cyqsk` (shared lists), `gzn65k` (multiple and shared calendars),
and `jhwyxg` (agent-to-agent messaging across Harness installs).

This builds directly on the single-account sealed sync foundation
([sealed-account-sync.md](./sealed-account-sync.md)): every Harness user already has a Google
sign-in, per-device P-256 keypairs (iPhone Secure Enclave/Keychain via `SealedDeviceStore`, Mac
Keychain via `safeStorage`/Keychain adapter, web non-extractable WebCrypto in IndexedDB), and a
signed append-only account device chain (`sealed_chain`). Cross-user sharing reuses those exact
device keys and RFC 9180 HPKE + AES-256-GCM + ECDSA P-256 primitives with strict cryptographic
domain separation (`harness/share/v1/*`) so one device enrollment serves both personal sync and
cross-user sharing.

## 1. Identity and invites (no QR or pairing codes)

- **Identity:** A Harness user is their verified Google sign-in (`actorId = google-<sub>`,
  normalized lower-case verified email from `GoogleIdentityService`, requiring
  `session.actor.emailVerified === true`).
- **Directory registration:** When a signed-in user opens Harness, `POST
/api/share/v1/directory/register` records `(actor_id, email_normalized, display_name)` strictly
  from the server-verified Google session (`session.actor`), never from client-supplied body fields.
- **Invite by email only:** To share a resource, an `owner` invites another Harness user by email
  (`POST /api/share/v1/resources/:id/invites`). **No QR code or pairing code exists in any flow.**
- **Accept / Decline / Cancel in Harness:** The invitee sees pending incoming invites in their
  Harness (`GET /api/share/v1/invites`) and taps Accept or Decline (`POST
/api/share/v1/invites/:inviteId/accept|decline`). The owner may cancel a pending invite (`POST
/api/share/v1/resources/:id/invites/:inviteId/cancel`).
- **Existing Harness user (already enrolled):**
  1. Owner resolves the email via rate-limited `GET /api/share/v1/directory/lookup?email=...`,
     which returns only `{ found, actorId, displayName }` (no device list or `sealed_chain`).
  2. Owner's client checks its local TOFU peer pin (`email_normalized -> actorId`). If an existing
     pin maps that email to a different `actorId`, the client fails closed.
  3. Owner appends a signed `invite` entry to `share_chain` naming `{ inviteId, email, account,
role }` via `POST /api/share/v1/resources/:id/invites`. Establishing the invite creates an
     auditable counterparty relationship on Hub and broadcasts a content-free `topic: 'share'`
     notice to the invitee.
  4. Owner fetches `GET /api/share/v1/directory/chain/:actorId` (now authorized as invite
     counterparty), verifies the invitee's `sealed_chain` from genesis against any existing
     `(actorId -> {seq, head})` pin, pins the verified head, and pre-wraps HPKE grants strictly for
     active `role === 'admin'` devices of the invitee (`POST /api/share/v1/resources/:id/grants`).
  5. Hub gates `GET /api/share/v1/resources/:id/grants` until the invitee accepts, so the invitee
     decrypts immediately on Accept even if the owner is offline. Pending invites expire after 30
     days if unaccepted.
  6. When the invitee taps Accept, their active `admin` device verifies the resource's `share_chain`
     and the owner's `sealed_chain`, pins both, appends a signed `accept` entry to `share_chain`,
     and unwraps their HPKE grant. If the owner rotated epochs while the invite was pending, either
     the owner re-wrapped for the pending pre-bound invite on rotate or the late `accept` pokes the
     owner (`topic: 'share'`) to wrap the current epoch (same flow as `accepted_awaiting_keys`).
  7. If the invitee declines or the owner cancels an invite where `invite.account !== null` (grants
     may have been pre-wrapped), `decline`/`cancel` marks `stale = true` in `share_chain` unless
     `cancel` carries an atomic `nextCommitment`, and the owner MUST rotate to `epoch + 1` before
     sealing new writes so declined/cancelled devices can never read future epochs even under a
     malicious server.
- **Not-yet-enrolled email:**
  1. Owner appends a signed `invite` entry with `{ inviteId, email, account: null, role }` and
     wraps no grants yet.
  2. When that person signs into Harness with that verified Google email, enrolls their first
     `admin` device (`sealed_chain` genesis), and taps Accept, the Hub verifies
     `session.actor.email.toLowerCase() === invite.email` and marks the invite
     `accepted_awaiting_keys` with their `actorId`, sending a `topic: 'share'` notice to the owner.
  3. Any active `admin` device of the owner fetches `GET /directory/chain/:actorId`, verifies the
     new user's `sealed_chain` from genesis, pins `(email -> actorId, head)`, appends a signed
     `bind` entry binding `{ inviteId, account }` in `share_chain`, and uploads HPKE grants for the
     invitee's active `admin` devices.
- **New device added by an existing member:** Any active already-granted `admin` device of that
  member (or of the owner) verifies the member's updated `sealed_chain` and wraps the current epoch
  keys for the newly enrolled `admin` device.
- **Revoked device inside a member's account:** Whenever an owner's client refreshes a co-member's
  `sealed_chain` and detects that a device previously granted the current epoch is now inactive
  (`active === false`) in that member's `sealed_chain`, the owner marks the resource locally stale
  and rotates to `epoch + 1`, wrapping grants strictly for remaining active `admin` devices across
  all active `accepted` members.

## 2. Threat model

| Party                                              | Can                                                                                                         | Cannot                                                                                                                                 |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare, Hub, D1, R2, or Relay operator         | See resource ids, member actor ids, invite emails, roles, epochs, timestamps, padded envelope sizes         | Read list titles/items, calendar names/events, agent prompts/messages, or encrypted resource names                                     |
|                                                    | Drop, delay, or reorder ops/pokes; withhold a newer chain head until another device reconciles              | Forge a member, inject a listening device, wrap valid fake keys (commitments reject), synthesize ECDSA high-S forks, or roll back pins |
|                                                    | Hand pre-wrapped invite grants early to an invited user who later declines (mitigated by rotate-on-decline) | Hand keys to an uninvited user or read future epochs written after decline/cancel rotation                                             |
| Malicious Hub lying on first `/directory/lookup`   | Attempt email-to-account substitution on first-ever contact before any TOFU pin exists                      | Silently swap an already-pinned peer's `actorId` or `sealed_chain` on subsequent shares/updates (local TOFU pins fail closed)          |
| Authenticated user probing `/directory/lookup`     | Attempt email lookup within strict per-actor rate limits (20/hour)                                          | Bulk-enumerate users, read arbitrary `sealed_chain`s (`GET /directory/chain/:actorId` requires invite/co-membership), or list devices  |
| Attacker with a user's Google session only         | Read ciphertext or post garbage the clients reject                                                          | Decrypt any resource or forge valid sender signatures (Google sign-in never unlocks device private keys)                               |
| Malicious `viewer` member                          | Decrypt content for epochs they legitimately held; wrap grants only for their own `admin` devices           | Post ops/objects (server 403), poison another member's grants (server 403), or forge mutations (clients verify `senderSig` + role)     |
| Compromised `editor` member                        | Read and write valid ops in current epoch, signed under their own `(account, device)`                       | Invite/revoke/bind/cancel users, change roles, rotate keys, transplant an owner's signed envelope onto another `objectId`/`revision`   |
| Revoked or demoted member (+ colluding server)     | Keep plaintext already decrypted before revocation; observe `objectId` hash correlation if given raw D1     | Read envelopes written after rotation (`epoch + 1`), or inject new ops/snapshots under old `epoch < E` after clients pin rotation `E`  |
| Compromised `bot` or `recovery` device             | Act only on its own account's `sealed_chain` permissions                                                    | Sign `share_chain` entries or receive cross-user personal `list`/`calendar` HPKE grants (restricted to `role === 'admin'`)             |
| Older or newer Harness version                     | Read v1 envelopes; preserve unknown optional payload fields; safely surface unknown future major versions   | Crash or corrupt local state when receiving `v > 1` or `minReaderVersion > 1`                                                          |
| Misconfigured production deploy with mock env flag | Fail closed: `resolveShareMockMode` throws `ShareMockProductionError` at startup/resolution                 | Expose fake identities, skip Google auth, or leak mock fixtures in production                                                          |

**Residual risks accepted for v1:**

1. Metadata/traffic analysis: Hub sees the sharing graph (`actor_id`, `email`, roles, epochs,
   padded sizes, timestamps).
2. First-contact directory trust: Without QR/out-of-band fingerprint verification (explicitly
   disallowed by Daniel's no-QR/no-codes rule), first-ever email resolution trusts Hub + Google
   verified-email binding; subsequent interactions are protected by local TOFU pinning of
   `(email_normalized -> actorId)` and `(actorId -> sealed_chain pin)`.
3. Web trust boundary: Web Hub trusts Hub-served JS bundles (mitigated by native Mac/iPhone apps
   and Subresource Integrity).
4. Stable `indexKey` across rotations: Retaining `indexKey` when rotating `dataKey` keeps snapshot
   `objectId`s stable without rewriting all objects (matching `sealed-account-sync.md`). Hub still
   blocks revoked members with HTTP 403 on all reads.
5. Historical-replay server ordering on initial catch-up: A malicious server colluding with a
   revoked `editor` could rewrite un-fetched pre-rotation `epoch < E` history before a brand-new
   device first syncs; once a device has synced past rotation `E`, it rejects any newly arriving
   `epoch < E` ops and any snapshot epoch regression.
6. Partition/fork visibility: A malicious server that forks a `share_chain` can partition two
   devices until one observes a conflicting head, at which point pinning detects the fork.

## 3. Cryptography

No home-made crypto. Every primitive matches [sealed-account-sync.md](./sealed-account-sync.md)
and interoperates byte-for-byte between TypeScript (`@hpke/core` pinned `1.10.1` + WebCrypto) and
Apple platforms (`CryptoKit.HPKE` + Secure Enclave / Keychain P-256).

| Artifact                 | Algorithm / Construction                                                                                                                                                               | Purpose                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Device KEM key           | P-256 ECDH (`SealedDeviceKeys.kem`), Secure Enclave / Keychain / WebCrypto non-extractable                                                                                             | Unwraps cross-user HPKE resource key grants                                             |
| Device signing key       | P-256 ECDSA SHA-256 (`SealedDeviceKeys.signing`), canonical **low-S** raw `r‖s` (64 bytes, `1 <= r < n`, `1 <= s <= floor(n/2)`)                                                       | Signs `share_chain` and `ShareEnvelope` without signature malleability                  |
| Resource symmetric keys  | Random 32-byte `dataKey` + 32-byte `indexKey` per `(resourceId, epoch)` (16-byte random `resourceId`)                                                                                  | Seals ops, snapshots, and metadata via `sealedRecord`                                   |
| Resource key commitment  | `SHA-256("harness/share/v1/commit\0" ‖ resourceId(16) ‖ epoch(u32be) ‖ dataKey(32) ‖ indexKey(32))`                                                                                    | Domain-separated commitment binding unwrapped grant to chain                            |
| Cross-user key grant     | HPKE RFC 9180 base mode `DHKEM(P-256, HKDF-SHA256) / HKDF-SHA256 / AES-256-GCM`, info = `"harness/share/v1/grant\0" ‖ canonical({epoch, recipientAccount, recipientDevice, resource})` | Delivers `dataKey ‖ indexKey` (64 B) to one verified `admin` device                     |
| Outer encrypted envelope | `sealedRecord` (`0x01 ‖ resourceId(16) ‖ epoch(u32be) ‖ objectId(32) ‖ revision(u64be) ‖ salt(16) ‖ nonce(12) ‖ AES-256-GCM(padded JSON)`)                                             | Confidentiality, integrity, header AAD, bucketed size padding                           |
| Resource chain signature | Low-S ECDSA P-256 over `"harness/share/v1/chain\0" ‖ canonical({at, body, byAccount, byDevice, prev, resource, seq})`                                                                  | Authenticates membership, roles, revocations, and epochs                                |
| Inner envelope signature | Low-S ECDSA P-256 over `"harness/share/v1/envelope\0" ‖ utf8(body)` where outer record holds `{ body: "<UTF-8 JSON string>", senderSig: "<base64url>" }`                               | Proves sender identity + binds `objectId`/`revision` + avoids float re-canonicalization |

**Domain-separation implementation note:** Outer `sealedRecord` intentionally reuses
`"harness/sealed/v1/record"` HKDF info (safe because every shared resource epoch has a fresh random
32-byte `dataKey`, and the inner signed envelope uses `"harness/share/v1/envelope\0"`). Because
`sealedScopeKeys()` / `SealedScopeKeys.init` compute `"harness/sealed/v1/commit\0"`,
`shareGrant.ts` and `ShareGrant.swift` MUST compute `shareCommitment(raw)` (`"harness/share/v1/commit\0"`)
independently and NEVER compare against `ScopeKeys.commitment`.

**Canonical low-S ECDSA rule:** Because `prev` hashes the signed entry including `sig`, both
`shareChainEntry.ts` / `shareEnvelope.ts` and `ShareChain.swift` / `ShareEnvelope.swift` MUST
normalize every generated P-256 signature to low-S (`if s > n/2 then s = n - s`, where `n` is the
NIST P-256 curve order) and reject any non-canonical high-S signature during verification. This
eliminates signature malleability forks by a malicious server.

**Device role restriction (`SealedRole`):**

- Only `device.role === 'admin'` in `sealed_chain` may sign `share_chain` entries or receive
  cross-user HPKE grants. `bot` devices NEVER sign `share_chain` and NEVER receive personal `list`
  or `calendar` grants.
- `recovery` devices recover account access by enrolling a new `admin` device (per
  `sealed-account-sync.md`), after which co-members or another `admin` device wrap current resource
  epochs for the new `admin` device.
- For `agent-channel` (`jhwyxg`), v1 channels run on the user's `admin` devices (local agents on
  Mac/iPhone/Hub); any future scoped-bot participation requires explicit per-channel opt-in.

### Device key storage (keys never leave devices)

All platforms persist the unified `SealedDeviceKeys` used for both personal `sealed_chain` and
cross-user sharing:

| Platform | Storage mechanism                                                                                                                                                                                                                                                                                   | Key protection                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| iPhone   | `SealedDeviceStore` (Secure Enclave / Keychain, `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, `kSecAttrSynchronizable = false`)                                                                                                                                                               | Non-exportable hardware / Keychain-only                          |
| Mac      | `ShareMacKeyStoreAdapter` (Electron `safeStorage` OS Keychain sealing a `0600` atomic file, matching `RemoteHostStoreAdapter.ts`; fails closed when `safeStorage` unavailable; keys generated `extractable: true` solely to seal into `safeStorage` and re-imported `extractable: false` in memory) | OS Keychain-encrypted at rest; non-extractable in runtime memory |
| Web      | `shareWebKeyStore` (WebCrypto `CryptoKeyPair` generated with `extractable: false`, stored directly in IndexedDB)                                                                                                                                                                                    | Non-extractable by JavaScript                                    |

### Resource membership and epoch chain (`share_chain`)

Each shared resource has an append-only hash-chained log (`seq` from `0`, `prev = SHA-256` hex of
canonical signed previous entry, `""` for `seq = 0`). Fixed-schema integer-only fields use
`sealedCanonical` (identical in TS and Swift `SealedJson`). Every client verifies:

1. **Structural & domain invariants:**
   - Every entry MUST satisfy `entry.resource === resourceId`, contiguous `seq` (`0, 1, 2, ...`),
     matching `prev`, valid canonical low-S signature by `byDevice`, and a known `body.type`
     (unknown `body.type` fails closed with `ShareError('UNSUPPORTED_VERSION')`).
   - `inviteId` values MUST be unique per resource. Owners cannot be invited, role-changed,
     revoked, or leave. A `revoked`, `left`, or `declined` member may be re-invited with a fresh
     `inviteId`.
2. **Historical vs. live device verification (prevents bricking on device upgrade/revocation):**
   - **Historical entries (`seq <= pin.seq`, or any entry superseded by a later entry signed by a
     currently active `admin` device — including when a new joiner verifies from genesis with
     `pin == null`):** `byDevice` MUST exist in `byAccount`'s verified `sealed_chain` with `role ===
'admin'`. Revoking an old iPhone later in `sealed_chain` MUST NOT invalidate historical
     `create` or `invite` entries it signed while active.
   - **Newly observed un-superseded entries (`pin != null && seq > pin.seq`):** Any newly observed
     `share_chain` entry signed by a device that is ALREADY `active === false` in `byAccount`'s
     verified `sealed_chain` MUST be rejected.
   - **Tip check:** If the latest entry at the chain tip was signed by a device now `active ===
false` in `byAccount`'s `sealed_chain`, mark `stale = true` until an active `admin` device of
     the `owner` appends `rotate`.
3. **Entry authorization rules:**
   - `create` (`seq = 0`, `prev = ""`): sets `kind` (`'list' | 'calendar' | 'calendar-event' |
'agent-channel'`), sets `ownerAccount = byAccount`, adds owner as `accepted` with role
     `'owner'`, records epoch `0` `shareCommitment`, initializes `roleByEpoch[0][byAccount] =
'owner'`.
   - `invite`: signed only by `owner`; adds a `pending` invite `{ inviteId, email, account: string
| null, role: 'editor' | 'viewer' }`.
   - `bind`: signed only by `owner`; binds a verified `account` to a `pending` email invite
     (`account === null`) after the invitee enrolls and accepts on Hub, transitioning member to
     `accepted` and recording their role in `roleByEpoch[currentEpoch]`.
   - `accept`: signed by the invited `account` (when `invite.account === byAccount` was pre-bound
     at invite time and invite is `pending`); transitions member to `accepted` and records their
     role in `roleByEpoch[currentEpoch]`.
   - `decline`: signed by the invited `account` (when `invite.account === byAccount` and invite is
     `pending`); transitions invite to `declined` and sets `stale = true` (because grants may have
     been pre-wrapped).
   - `cancel`: signed only by `owner` on a `pending` invite; transitions invite to `cancelled`. If
     `invite.account !== null`: requires either `nextCommitment` (atomic cancel+rotate advancing
     `epoch` by `1`) or sets `stale = true`.
   - `role`: signed only by `owner`; updates an `accepted` non-owner member between `'editor'` and
     `'viewer'`. When demoting `'editor' -> 'viewer'`, either carries `nextCommitment` (atomic
     role+rotate) or sets `stale = true` so the demoted editor cannot write under the old key.
   - `revoke`: signed only by `owner`; marks target non-owner member `revoked`. If `nextCommitment`
     is provided, atomically advances `epoch` to `epoch + 1`, records `nextCommitment`, snapshots
     `roleByEpoch[epoch + 1]` for remaining `accepted` members, and keeps `stale = false`;
     otherwise sets `stale = true` until `rotate`.
   - `leave`: signed by an active non-owner `accepted` member (`byAccount === member`); marks them
     `left` and sets `stale = true` until `owner` appends `rotate`.
   - `rotate`: signed only by `owner`; advances `epoch` by exactly `1`, records the new
     `shareCommitment`, snapshots `roleByEpoch[epoch + 1]` for active `accepted` members, and
     clears `stale = false`.
4. **Rollback & fork protection:** Clients pin `(seq, head)` per `resourceId` and refuse shorter
   or conflicting chains.
5. **Stale-write guard:** When `stale === true` (after `leave`, `decline`, non-atomic
   `cancel`/`role`/`revoke`, or detected peer `admin` device revocation), clients refuse to seal
   new writes until an active `admin` device of the `owner` rotates to `epoch + 1`.

### Key rotation on member removal (atomic revoke + rotate)

1. Owner generates fresh `epoch + 1` 32-byte `dataKey` (retaining `indexKey`).
2. Owner signs a `revoke` entry carrying `nextCommitment = shareCommitment(resourceId, epoch + 1,
newDataKey, indexKey)` (single atomic chain step).
3. Owner wraps HPKE grants for `epoch + 1` strictly for active `admin` devices of remaining
   `accepted` members (never the revoked member, never revoked or `bot` devices).
4. Hub validates `seq`/`prev`, `byAccount === session.actor.id`, and `owner` role, atomically
   stores the chain entry + updates `share_members` + updates `share_resources.current_epoch` +
   stores new grants + deletes pending invites for the revoked member, and pokes all remaining
   members' `AccountSyncObject`s.
5. Remaining members verify the new chain head, unwrap `epoch + 1`, verify `shareCommitment`, and
   resume writing on `epoch + 1`. Historical `epoch < E` ops remain verifiable against
   `roleByEpoch[op.epoch]`, while Hub rejects any new writes with `header.epoch !== current_epoch`
   and clients reject any newly arriving op or snapshot regression with `header.epoch < E`.

## 4. Versioned message envelope (`ShareEnvelope`)

To guarantee byte-identical TS and Swift signatures across floats, unicode, and unknown future
fields (Swift `SealedJson` intentionally rejects floating-point numbers), each `sealedRecord`
plaintext is a detached-signature wrapper:

```json
{
	"body": "{\"v\":1,\"minReaderVersion\":1,\"senderHarnessVersion\":\"0.1.5\",\"resource\":\"...\",\"epoch\":0,\"objectId\":\"...\",\"revision\":0,\"channelKind\":\"list\",\"type\":\"list.item.upsert\",\"id\":\"...\",\"senderAccount\":\"google-123\",\"senderDevice\":\"...\",\"sentAt\":1796048648000,\"payload\":{...}}",
	"senderSig": "<base64url-low-s-ecdsa-p256-r||s>"
}
```

Where `senderSig` is a canonical low-S ECDSA P-256 signature over
`"harness/share/v1/envelope\0" ‖ utf8(body)`. Optional `replyTo` is omitted when absent (never
`null`). `body` parses as `ShareEnvelopeBody`:

| Field                  | Type              | Binding / Rule                                                                               |
| ---------------------- | ----------------- | -------------------------------------------------------------------------------------------- |
| `v`                    | `number` (int)    | Envelope schema version (`1` for v1)                                                         |
| `minReaderVersion`     | `number` (int)    | Minimum reader version required to interpret `payload` (`1` for v1)                          |
| `senderHarnessVersion` | `string`          | Semver string of sender's Harness build (informational)                                      |
| `resource`             | `string`          | 16-byte base64url; MUST equal `toBase64Url(header.scopeId)`                                  |
| `epoch`                | `number` (uint32) | MUST equal `header.epoch`                                                                    |
| `objectId`             | `string`          | 32-byte base64url; MUST equal `toBase64Url(header.objectId)` (blocks transplant)             |
| `revision`             | `number` (int>=0) | Non-negative safe integer (`0` for ops); MUST equal `Number(header.revision)`                |
| `channelKind`          | `string`          | `'list' \| 'calendar' \| 'calendar-event' \| 'agent-channel'`                                |
| `type`                 | `string`          | Domain event/object type (e.g. `list.item.upsert`, `calendar.event.upsert`, `agent.message`) |
| `id`                   | `string`          | Unique idempotency ID (clients deduplicate per resource by `id`)                             |
| `senderAccount`        | `string`          | Sender's `actorId`                                                                           |
| `senderDevice`         | `string`          | 16-byte base64url device ID in `senderAccount`'s `sealed_chain`                              |
| `sentAt`               | `number` (int)    | Unix epoch milliseconds                                                                      |
| `replyTo`              | `string?`         | Optional message ID (omitted when absent)                                                    |
| `payload`              | `object`          | Domain fields (floats, nested objects, unknown optional fields allowed)                      |

**Cross-version & cryptographic verification rules (`openShareEnvelope`):**

1. **Outer authentication first:** Always open outer `sealedRecord` (`version === 1`; version `> 1`
   throws `ShareError('UNSUPPORTED_VERSION')`) and check `header.scopeId === resourceId` and
   `header.epoch === keys.epoch`.
2. **Future major version (`v > 1` or `minReaderVersion > 1`):** After outer `sealedRecord`
   authentication and header binding (`resource`, `epoch`, `objectId`, `revision`) succeed,
   sanitize field types/lengths and return `{ status: 'unsupported-version',
unverifiedFutureVersion: true, v, minReaderVersion, senderHarnessVersion, id, channelKind,
sentAt }` without crashing or mutating local state. UIs display "Update Harness to view this
   update."
3. **Forward-compatible minor additions (`v === 1`, `minReaderVersion <= 1`):** Because `senderSig`
   signs the exact UTF-8 `body` bytes, unknown optional fields in `payload` verify cleanly on TS
   and Swift without re-canonicalization. Readers ignore unknown fields and preserve unknown `type`
   records without crashing.
4. **Sender, device, role & epoch enforcement:**
   - Verify canonical low-S `senderSig` against `senderDevice`'s public signing key from
     `senderAccount`'s verified `sealed_chain` (`role === 'admin'`).
   - Verify `shareChain.roleByEpoch[envelope.epoch][envelope.senderAccount]` is `'owner'` or
     `'editor'` (`'viewer'` writes are cryptographically rejected even under a malicious server).
   - Reject any newly arriving op (after client pinned rotation `E`) or snapshot object whose
     `header.epoch < minAcceptedEpoch` (or snapshot `revision <= lastSeenRevision` for the same
     `objectId`).

## 5. Transport and Hub API (`/api/share/v1/*`)

Reuses the Hub backend (D1 migration `0010-shared-resources.sql`, `config.CACHE` R2 spillover with
`share/` key prefix over 32 KiB up to 4 MiB, `hub_rate_limits` queried directly with actor-scoped
key `share-dir:${actorId}` and 3600s window, Google session auth via cookie or `Authorization:
Bearer` requiring `session.actor.emailVerified === true`, `X-Harness-Device` header,
`Cache-Control: private, no-store`, no CORS) and `AccountSyncObject` in `packages/relay` for live
WebSocket pokes (`share-ops`, `share-objects`, `share-chain`, content-free broadcast topic `share`,
and `scopesPerSocket` raised from `64` to `256` in `syncWire.ts` for `gzn65k` single-event shares).

**Live notification rule:** `SyncSockets.poke()` only reaches sockets subscribed to a `scope`
(`resourceId`). Incoming invites, `accepted_awaiting_keys`, revocations, and any update for an
unsubscribed resource MUST send `/changed` with `topic: 'share'` (broadcast via `everyone()`),
while subscribed resource ops/objects/chain updates also send `/poke`.

**Chain & D1 consistency rule:** `POST /api/share/v1/resources/:id/chain` ONLY accepts `bind` and
`rotate` entries (verifying `entry.byAccount === session.actor.id` and `owner` role), updating
`share_resources.current_epoch` / `share_members` in the same D1 batch. All other transitions
(`create`, `invite`, `accept`, `decline`, `cancel`, `role`, `revoke`, `leave`) go through their
typed endpoints so `share_chain` and D1 projection tables never diverge.

| Endpoint                                                    | Auth / Role                                     | Purpose                                                                                                                           |
| ----------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/share/v1/directory/register`                     | Verified Google user                            | Upserts caller's `(actor_id, email_normalized, display_name)` from `session.actor`                                                |
| `GET /api/share/v1/directory/lookup?email=...`              | Verified Google user (20/hr limit)              | Resolves email to `{ found, actorId, displayName }` (no chain or devices returned)                                                |
| `GET /api/share/v1/directory/chain/:actorId`                | Co-member or invite counterparty                | Returns `:actorId`'s public `sealed_chain` entries for local key/revocation checks                                                |
| `POST /api/share/v1/resources`                              | Verified Google user                            | Creates shared resource, stores genesis `share_chain` entry + initial owner grants                                                |
| `GET /api/share/v1/resources?kind=&cursor=&limit=`          | Verified Google user                            | Paged list of resources where caller is active `accepted` member (metadata only)                                                  |
| `GET /api/share/v1/resources/:id/chain?after=N`             | Active or pending member                        | Reads append-only `share_chain` entries (200 per page)                                                                            |
| `POST /api/share/v1/resources/:id/chain`                    | `owner` (`bind` / `rotate` only)                | Appends signed `bind` or `rotate` entry (`seq`/`prev` + `byAccount` checked)                                                      |
| `POST /api/share/v1/resources/:id/invites`                  | `owner`                                         | Invites by email (`editor`/`viewer`), stores `invite` chain entry, rings invitee                                                  |
| `POST /api/share/v1/resources/:id/invites/:inviteId/cancel` | `owner`                                         | Cancels pending invite + stores `cancel` chain entry (+ optional atomic epoch grants)                                             |
| `GET /api/share/v1/invites`                                 | Verified Google user                            | Lists pending incoming invites matching caller's `actorId` or verified `email`                                                    |
| `POST /api/share/v1/invites/:inviteId/accept`               | Invited user                                    | Marks invite accepted (or awaiting keys), appends optional `accept` entry, rings owner                                            |
| `POST /api/share/v1/invites/:inviteId/decline`              | Invited user                                    | Marks invite declined, appends optional `decline` entry, rings owner to rotate                                                    |
| `POST /api/share/v1/resources/:id/members/:acct/role`       | `owner`                                         | Updates member role (`editor`/`viewer`) with `role` chain entry (+ optional rotation)                                             |
| `POST /api/share/v1/resources/:id/members/:acct/revoke`     | `owner`                                         | Revokes member + stores rotated epoch chain entry + new grants for remaining members                                              |
| `POST /api/share/v1/resources/:id/leave`                    | Non-owner active member                         | Marks member `left`, appends `leave` chain entry, rings owner to rotate                                                           |
| `POST /api/share/v1/resources/:id/grants`                   | `owner` (any member) / self (`editor`/`viewer`) | Stores opaque HPKE grants; non-owners restricted strictly to `recipientAccount === caller`                                        |
| `GET /api/share/v1/resources/:id/grants?device=ID`          | Active `accepted` member                        | Returns HPKE grants for caller's `(actorId, device)` (gated: `pending` -> 403)                                                    |
| `POST /api/share/v1/resources/:id/ops`                      | `owner` or `editor` (`viewer`→403)              | Appends sealed op envelopes (batch ≤ 64, op ≤ 256 KiB, total ≤ 1 MiB); checks `header.scopeId` & `header.epoch === current_epoch` |
| `GET /api/share/v1/resources/:id/ops?after&limit`           | Active `accepted` member                        | Reads paged encrypted op log (up to 200 entries / 2 MiB)                                                                          |
| `PUT /api/share/v1/resources/:id/objects/:objId`            | `owner` or `editor` (`viewer`→403)              | Upserts newest revision encrypted snapshot (inline ≤ 32 KiB, R2 ≤ 4 MiB; checks `header.epoch === current_epoch`; 409 stale)      |
| `GET /api/share/v1/resources/:id/objects/:objId`            | Active `accepted` member                        | Reads encrypted snapshot (`X-Sealed-Revision` header)                                                                             |
| `GET /api/share/v1/resources/:id/objects?after=N`           | Active `accepted` member                        | Lists changed object ids since resource change counter `N`                                                                        |

## 6. Permissions matrix

| Action                                                 | `owner` | `editor` | `viewer` | `pending` | `revoked` / `left` |
| ------------------------------------------------------ | ------- | -------- | -------- | --------- | ------------------ |
| Read chain / metadata                                  | Yes     | Yes      | Yes      | Yes       | No (403)           |
| Read grants / ops / snapshots                          | Yes     | Yes      | Yes      | No (403)  | No (403)           |
| Post ops / put snapshots (at `current_epoch` only)     | Yes     | Yes      | No (403) | No (403)  | No (403)           |
| Wrap grants for own newly enrolled `admin` device      | Yes     | Yes      | Yes      | No (403)  | No (403)           |
| Wrap grants for other members' devices                 | Yes     | No (403) | No (403) | No (403)  | No (403)           |
| Invite / bind / cancel / change role / revoke / rotate | Yes     | No (403) | No (403) | No (403)  | No (403)           |
| Leave resource                                         | No      | Yes      | Yes      | No        | No                 |

## 7. Mock mode plan (`mock-mode` skill checklist)

Per the `mock-mode` skill, real two-user cross-account sharing tests require two Google OAuth
accounts, two enrolled devices, and a reachable Hub + Relay deployment (~10–15 minutes per cycle
plus sign-in, and must **NEVER** touch real personal accounts such as Frances's without Daniel's
explicit approval).

1. **Cost of one real test:** ~$0 direct API spend, 10–15 minutes per round-trip across two Google
   accounts and devices. Therefore **Mock mode first** is built before integration and child work.
2. **Mock switch and production guard:** `HARNESS_SHARE_MOCK=1`, resolved solely through
   `resolveShareMockMode(env, context)` in
   `packages/remote/src/utils/networking-security/shareMockGuard.ts`. Fails closed (throws
   `ShareMockProductionError`) whenever `NODE_ENV=production`, `HARNESS_ENVIRONMENT=production`,
   `HARNESS_HUB_ENV=production`, `isProductionBuild === true`, `HARNESS_PUBLIC_ORIGIN` is
   non-loopback, `context.host` is non-loopback, or `context.host` is omitted without an explicit
   `context.isTestRuntime === true` marker. Covered by an automated production-guard test.
3. **Adapters and fixtures:**
   - Transport interface: `ShareTransportPort` (real adapter: `ShareHttpTransport` calling
     `/api/share/v1`; mock adapter: `ShareMockHub` deterministic in-memory relay).
   - Fake identities: `alice@example.test` (`google-mock-alice`), `bob@example.test`
     (`google-mock-bob`), and `carol@example.test` (`google-mock-carol`) for 3-party revocation
     and not-yet-enrolled invite flows. Zero network calls (`globalThis.fetch` asserted uncalled in
     mock mode via automated test).
   - Failure fixtures (`shareMockFixtures.ts`): tampered ciphertext, forged HPKE grant commitment,
     high-S malleable ECDSA signature, cross-object/revision transplanted envelope, `viewer` forged
     write, non-owner grant-poisoning attempt, revoked member decrypt/write attempt, stale-epoch
     injection attempt, forked/rolled-back chain, email-to-actor TOFU pin mismatch, unsupported
     future envelope version (`v: 2` / `minReaderVersion: 2`), stale-revision conflict (`409`),
     directory rate-limit (`429`), and unverified-email/auth errors (`401`/`403`).
   - Visibility: `resolveShareMockMode` returns `{ enabled: true, badge: 'MOCK', logPrefix: '[MOCK]' }`
     for UI badges and structured logs so mocked evidence can never pass as live proof.
4. **Test split & release check:** All unit tests, two-user/three-user crypto flows, zero-plaintext
   canary proofs, Workerd/Miniflare Hub integration tests, and child-feature (`1cyqsk`, `gzn65k`,
   `jhwyxg`) UI/E2E tests run in mock mode or local Workerd by default. One release-time real-path
   smoke check uses two dedicated test Google accounts against staging Hub behind an explicit
   `HARNESS_SHARE_LIVE_SMOKE=1` flag (spend cap: $0 / 1 staging round-trip).
5. **Fixture refresh:** Whenever `ShareEnvelope` version bumps or `/api/share/v1` wire fields
   change, the PR author regenerates `packages/remote/test/support/share-vectors.json` and updates
   `shareMockFixtures.ts` in the same PR.

## 8. Contracts for child features

All three child items consume `ShareClientService` + `ShareEnvelope` from `packages/remote` and
`/api/share/v1/*` from `packages/hub` without reimplementing crypto, invites, or key rotation:

| Child item | `channelKind`                    | Envelope `type` values                                                                       | Notes                                                                                                        |
| ---------- | -------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `1cyqsk`   | `'list'`                         | `list.meta`, `list.item.upsert`, `list.item.toggle`, `list.item.reorder`, `list.item.delete` | Both/Personal tabs, live ops + periodic snapshot object, agent permission flags inside encrypted `list.meta` |
| `gzn65k`   | `'calendar'`, `'calendar-event'` | `calendar.meta`, `calendar.event.upsert`, `calendar.event.delete`                            | Whole shared calendar OR single shared event resource with its own symmetric key                             |
| `jhwyxg`   | `'agent-channel'`                | `agent.message`, `agent.task`, `agent.receipt`, `agent.policy`                               | Pairwise encrypted channel; receiver rules default to ask-owner-before-acting; `replyTo` links receipts      |

## 9. Harness Modules Pipeline & Module Map

Per Daniel's module pipeline rules on `yh3h0t`, every module below stays within `harness.audit.json`
limits (`maxFileLines: 220`, `maxClassLines: 120`, `maxMethodLines: 35`, `maxFunctionLines: 55`,
`maxParameters: 4`):

1. **Spec + threat model review first** (no modules built before this spec is reviewed).
2. **Contracts authored by Gemini 4 Neon** (`harness task feature` + `harness task add` with full
   `wantedContract`, explicit `verificationFiles`, and declared `check.argv`).
3. **One independent review pass per contract by a separate Gemini 4 Neon reviewer**, recorded on
   `yh3h0t` before any module build begins.
4. **Module builds executed by Gemini 4 Hydrogen** (`--model gemini-4-hydrogen`, never Haiku, never
   Neon), one module job per module below, each shipping its own tests + verification output (and
   recording token usage + pass/fail for the Hydrogen benchmark).
5. **Integration, relevant tests only, PR merges, and rollout** (web -> Mac -> iPhone direct
   install).

### Wave 1 — Crypto & protocol core (`packages/remote`)

| #   | Module ID                                          | Primary file(s)                                                          | Owns                                                                                     |
| --- | -------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| 1   | `remote.model.networking-security-share-types`     | `packages/remote/src/models/networking-security/Share.types.ts`          | Core share resource, membership, chain, grant, envelope, and peer pin types              |
| 2   | `remote.model.networking-security-share-transport` | `packages/remote/src/models/networking-security/ShareTransport.types.ts` | `ShareTransportPort`, Hub wire request/response types, and mock config types             |
| 3   | `remote.model.networking-security-share-error`     | `packages/remote/src/models/networking-security/ShareError.ts`           | Typed `ShareError` + `ShareMockProductionError` with machine-readable error codes        |
| 4   | `remote.function.networking-security-share-perms`  | `packages/remote/src/utils/networking-security/sharePermissions.ts`      | Role rank (`owner`/`editor`/`viewer`) and action permission matrix                       |
| 5   | `remote.function.networking-security-share-mock`   | `packages/remote/src/utils/networking-security/shareMockGuard.ts`        | `HARNESS_SHARE_MOCK=1` switch + fail-closed production guard                             |
| 6   | `remote.function.networking-security-share-ecdsa`  | `packages/remote/src/utils/networking-security/shareEcdsaLowS.ts`        | Canonical P-256 low-S normalization & verification helper (eliminates malleability)      |
| 7   | `remote.function.networking-security-share-entry`  | `packages/remote/src/utils/networking-security/shareChainEntry.ts`       | Canonical JSON, `share_chain` low-S ECDSA sign/verify, entry hash, and `shareCommitment` |
| 8   | `remote.function.networking-security-share-apply`  | `packages/remote/src/utils/networking-security/shareChainApply.ts`       | Pure state transitions for all 10 `share_chain` entry types + `roleByEpoch` updates      |
| 9   | `remote.function.networking-security-share-chain`  | `packages/remote/src/utils/networking-security/shareChain.ts`            | Full `share_chain` verifier: historical vs live `admin` device checks, pins, stale flags |
| 10  | `remote.function.networking-security-share-grant`  | `packages/remote/src/utils/networking-security/shareGrant.ts`            | Cross-user RFC 9180 HPKE grant wrap/unwrap (`admin`-only) + `shareCommitment` checks     |
| 11  | `remote.function.networking-security-share-env`    | `packages/remote/src/utils/networking-security/shareEnvelope.ts`         | Detached-body low-S signed `ShareEnvelope` seal/open + `objectId`/`revision`/epoch/v>1   |
| 12  | `remote.script.share-vectors`                      | `packages/remote/scripts/share-vectors.ts`                               | Deterministic cross-platform vectors (`test/support/share-vectors.json`) for TS & Swift  |

### Wave 2 — Mock mode, client service & device keystores (`packages/remote`, `packages/hub`, `packages/desktop`)

| #   | Module ID                                             | Primary file(s)                                                                               | Owns                                                                                    |
| --- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 13  | `remote.function.networking-security-share-fixtures`  | `packages/remote/src/services/networking-security/share-client-service/shareMockFixtures.ts`  | Deterministic fake identities (`alice`/`bob`/`carol`) + all security failure fixtures   |
| 14  | `remote.service.networking-security-share-mock-hub`   | `packages/remote/src/services/networking-security/share-client-service/ShareMockHub.ts`       | Deterministic in-memory `ShareTransportPort` relay enforcing Hub roles & zero-fetch     |
| 15  | `remote.function.networking-security-share-http-call` | `packages/remote/src/services/networking-security/share-client-service/shareHttpRequest.ts`   | Authenticated HTTP request helper (`X-Harness-Device`, error mapping, response parsing) |
| 16  | `remote.service.networking-security-share-http`       | `packages/remote/src/services/networking-security/share-client-service/ShareHttpTransport.ts` | Real `ShareTransportPort` adapter speaking `/api/share/v1/*`                            |
| 17  | `remote.function.networking-security-share-trust`     | `packages/remote/src/services/networking-security/share-client-service/sharePeerTrust.ts`     | TOFU email->actor & `sealed_chain` pinning + peer device revocation detection           |
| 18  | `remote.function.networking-security-share-members`   | `packages/remote/src/services/networking-security/share-client-service/shareMembership.ts`    | Invite/accept/bind/decline/cancel/role/atomic revoke+rotate/leave/grant-wrap flows      |
| 19  | `remote.service.networking-security-share-client`     | `packages/remote/src/services/networking-security/share-client-service/ShareClientService.ts` | Thin facade (`<=120` class lines) + `packages/remote/src/index.ts` exports              |
| 20  | `hub.function.networking-security-share-web-keys`     | `packages/hub/src/utils/networking-security/shareWebKeyStore.ts`                              | Non-extractable WebCrypto P-256 `SealedDeviceKeys` store in IndexedDB                   |
| 21  | `desktop.adapter.networking-security-share-mac-keys`  | `packages/desktop/src/adapters/networking-security/ShareMacKeyStoreAdapter.ts`                | Mac OS Keychain (`safeStorage` `0600` sealed file, re-imported non-extractable)         |

### Wave 3 — Hub backend & Relay live pokes (`packages/hub`, `packages/relay`)

| #   | Module ID                                          | Primary file(s)                                                                  | Owns                                                                                                    |
| --- | -------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 22  | `hub.migration.shared-resources`                   | `packages/hub/db/migrations/0010-shared-resources.sql`                           | Reversible D1 schema for directory, resources, chains, members, invites, grants, ops, objects           |
| 23  | `relay.service.networking-security-sync-http`      | `packages/relay/src/lib/networking-security/sync/{SyncHttp,syncWire}.ts`         | Add `share-ops`/`share-objects`/`share-chain` pokes, `share` topic, `scopesPerSocket=256`               |
| 24  | `hub.function.networking-security-share-http`      | `packages/hub/src/routes/api/share/{shareHttp,shareStore}.ts` + `syncAccount.ts` | Problem responses, header/id checks, shared D1 membership/chain helpers, `ringAccount`                  |
| 25  | `hub.function.networking-security-share-directory` | `packages/hub/src/routes/api/share/shareDirectory.ts`                            | `/directory/register`, 20/hr rate-limited `/directory/lookup`, counterparty `/directory/chain/:actorId` |
| 26  | `hub.function.networking-security-share-resources` | `packages/hub/src/routes/api/share/shareResources.ts`                            | Create/list resources (paged + `?kind=`) and read/append `share_chain` (`bind`/`rotate`)                |
| 27  | `hub.function.networking-security-share-invites`   | `packages/hub/src/routes/api/share/shareInvites.ts`                              | Create email invites, cancel, list incoming invites, accept, decline                                    |
| 28  | `hub.function.networking-security-share-members`   | `packages/hub/src/routes/api/share/shareMembers.ts`                              | Role changes, atomic revoke+rotate, leave                                                               |
| 29  | `hub.function.networking-security-share-grants`    | `packages/hub/src/routes/api/share/shareGrants.ts`                               | Owner/self-scoped HPKE grant storage and `accepted`-gated grant retrieval                               |
| 30  | `hub.function.networking-security-share-ops`       | `packages/hub/src/routes/api/share/shareOps.ts`                                  | Encrypted op log append (`owner`/`editor`, `current_epoch` check) and paged read                        |
| 31  | `hub.function.networking-security-share-objects`   | `packages/hub/src/routes/api/share/shareObjects.ts`                              | Encrypted snapshot PUT/GET/list (inline ≤ 32 KiB, R2 `share/` ≤ 4 MiB, `current_epoch`, 409)            |
| 32  | `hub.function.networking-security-share-policy`    | `packages/hub/src/routes/api/share/sharePolicy.ts` + `v1/[...path]/+server.ts`   | Route dispatcher, verified Google session (`emailVerified`), `X-Harness-Device`, SvelteKit handler      |

### Wave 4 — Apple Swift parity & end-to-end proof (`packages/desktop/ios`, `packages/remote`, `packages/hub`)

| #   | Module ID                          | Primary file(s)                                                                            | Owns                                                                                      |
| --- | ---------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| 33  | `ios.sealed.share-chain`           | `packages/desktop/ios/App/App/Sealed/Share{Permissions,EcdsaLowS,Chain}.swift`             | Swift low-S ECDSA, `share_chain` verification & permissions parity                        |
| 34  | `ios.sealed.share-grant-envelope`  | `packages/desktop/ios/App/App/Sealed/Share{Grant,Envelope}.swift` + `Checks/SealedInterop` | Swift CryptoKit HPKE grant + detached-body envelope verified against `share-vectors.json` |
| 35  | `remote.test.share-zero-plaintext` | `packages/remote/test/share-zero-plaintext.test.ts`                                        | Recording-server zero-plaintext canary proof + tamper/mutant security suite               |
| 36  | `hub.test.share-api-workerd`       | `packages/hub/test/share-api-workerd.test.ts`                                              | Local Workerd/Miniflare integration proof of all `/api/share/v1/*` endpoints & roles      |

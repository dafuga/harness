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

### Membership periods and key epochs

Access is **per membership period**, for any number of members whose membership the owner can edit
at any time. A member can read what was sealed while they were part of the share and nothing sealed
before they joined. Every change to who can read mints a **new key epoch** (fresh random `dataKey`
and `indexKey`) that is wrapped only for the current members. No earlier key is ever copied into,
derived into or re-wrapped for a new member. A removed member keeps what they already had and never
receives a later epoch.

| Change                                    | Chain entry                        | New epoch                       | New epoch wrapped for (active `admin` devices) |
| ----------------------------------------- | ---------------------------------- | ------------------------------- | ---------------------------------------------- |
| Invite an enrolled user (pre-bound)       | `invite` with `nextCommitment`     | In the same entry               | Every `accepted` member plus this invitee      |
| Invite a not-yet-enrolled email (unbound) | `invite`, `account: null`          | None (nobody gains a key)       | Nobody                                         |
| Bind an unbound invite                    | `bind` with `nextCommitment`       | In the same entry               | Every `accepted` member including the new one  |
| Revoke                                    | `revoke`, normally with commitment | Same entry, else owner `rotate` | Remaining `accepted` members                   |
| Cancel a pre-bound invite                 | `cancel`, normally with commitment | Same entry, else owner `rotate` | `accepted` members (never the invitee)         |
| Demote `editor` to `viewer`               | `role`, normally with commitment   | Same entry, else owner `rotate` | Every `accepted` member, including the demoted |
| Leave, or decline a pre-bound invite      | `leave` / `decline`                | Owner `rotate` (chain is stale) | Remaining `accepted` members                   |
| Late accept (see step 6)                  | `accept`                           | Owner `rotate` (chain is stale) | Every `accepted` member including the late one |
| Any other owner rotation                  | `rotate`                           | In the same entry               | Every `accepted` member                        |
| Cancel or decline an unbound invite       | `cancel` / none                    | None                            | Nobody                                         |
| Promote `viewer` to `editor`              | `role`                             | None (read access is unchanged) | Nobody                                         |

A pending invitee is not a current member: the only epoch wrapped for them is the one their own
pre-bound `invite` mints. Later epochs, including those minted by other invites, are never wrapped
for them while they are pending. When a later epoch is minted before they accept, an honest Hub
deletes that grant and never returns it (section 5).

**No old invite re-admits anyone:** an account has at most one pending invite that names it, and an
accepted member cannot be invited, bound or accepted again. `revoke` and `leave` cancel the removed
account's pending invites, and an invite made before an account's last removal can never be accepted
or bound for it, whatever email it was sent to (section 3, rule 3).

### Invite flows

- **Existing Harness user (already enrolled):**
  1. Owner resolves the email via rate-limited `GET /api/share/v1/directory/lookup?email=...`,
     which returns only `{ found, actorId, displayName }` (no device list or `sealed_chain`). A hit
     lets this caller, if they own a resource, read that one actor's `sealed_chain` for 10 minutes.
  2. Owner's client checks its local TOFU peer pin (`email_normalized -> actorId`). If an existing
     pin maps that email to a different `actorId`, the client fails closed.
  3. Owner fetches `GET /api/share/v1/directory/chain/:actorId`, verifies the invitee's
     `sealed_chain` from genesis against any existing `(actorId -> {seq, head})` pin, and pins the
     verified head. This comes **before** the invite because the invite entry and its grants are
     stored atomically. An account with no published `sealed_chain` (`NOT_FOUND`) is not yet
     enrolled and follows the unbound path below.
  4. Owner mints fresh `epoch + 1` keys, appends a signed `invite` entry `{ inviteId, email,
account, role, nextCommitment }` and, **in the same request** (`POST
/api/share/v1/resources/:id/invites`), uploads `epoch + 1` HPKE grants for the active
     `role === 'admin'` devices of every `accepted` member (the owner included) and of the invitee.
     The Hub stores entry, epoch and grants together or not at all, then sends a content-free
     `topic: 'share'` notice to the invitee. The owner zeroes the raw keys after wrapping.
  5. Hub gates `GET /api/share/v1/resources/:id/grants` until the invitee accepts, so the invitee
     decrypts immediately on Accept even if the owner is offline. Pending invites expire after 30
     days if unaccepted. Expiry adds no chain entry, so the owner's client **cancels each
     still-pending pre-bound invite once its signed `invite` entry is 29 days old** (measured from
     that entry's `at`, one day before the Hub expiry), rotating atomically. While such a due invite
     is still pending, that client must not seal new writes on the resource.
  6. When the invitee taps Accept, their active `admin` device verifies the resource's `share_chain`
     and the owner's `sealed_chain`, pins both and appends a signed `accept` entry.
     - **On time** (no epoch was minted after their invite): their membership period starts at the
       invite's epoch and they unwrap their pre-wrapped grant. This includes anything sealed in that
       epoch between the invite and the tap.
     - **Late** (another membership change or rotation minted a newer epoch while they were
       pending): `accept` sets `stale = true`, adds them to no existing epoch, and rings the owner
       (`topic: 'share'`). The owner appends `rotate`; their membership period starts at that new
       epoch. An honest Hub has deleted the superseded
       invite-epoch grant and never returns it; clients reject it too. The owner never wraps an
       existing epoch for them, and members seal nothing new until the rotation.
  7. If the invitee declines, or the owner cancels an invite where `invite.account !== null` (grants
     were pre-wrapped), `decline` marks `stale = true`, and `cancel` marks `stale = true` unless it
     carries an atomic `nextCommitment`. The owner MUST be on a newer epoch before anyone seals new
     writes, so declined or cancelled devices can never read later epochs even under a malicious
     server. The 29-day expiry cancel in step 5 is the same signed `cancel`: an owner who was
     offline sends it on their next run, before writing, and the Hub MUST accept a cancel of an
     already-expired pending invite. A client applying it needs neither the cancelled invitee's
     `sealed_chain` nor a live invite row.
- **Not-yet-enrolled email:**
  1. Owner appends a signed `invite` entry with `{ inviteId, email, account: null, role }`, with
     **no** `nextCommitment` and no grants: nobody gains a key yet.
  2. When that person signs into Harness with that verified Google email, enrolls their first
     `admin` device (`sealed_chain` genesis), and taps Accept, the Hub verifies
     `session.actor.email.toLowerCase() === invite.email` and marks the invite
     `accepted_awaiting_keys` with their `actorId`, sending a `topic: 'share'` notice to the owner.
  3. Any active `admin` device of the owner fetches `GET /directory/chain/:actorId`, verifies the
     new user's `sealed_chain` from genesis, pins `(email -> actorId, head)`, mints fresh
     `epoch + 1` keys, and in one request appends a signed `bind` entry `{ inviteId, account,
nextCommitment }` with `epoch + 1` grants for every `accepted` member and the newly bound
     member. Their membership period starts there; nothing sealed earlier is ever wrapped for them.

### Devices

- **New device added by an existing member:** an active `admin` device of **that same member** that
  holds the current epoch verifies the member's updated `sealed_chain` and rewraps the **current**
  epoch for the new `admin` device (`rewrapShareGrant`, section 2). If no device of that member
  can (all lost, or none has the current epoch), the owner appends `rotate`, which wraps a fresh
  epoch for all of every member's active `admin` devices. An owner whose only remaining device is
  new (for example after recovery) appends that `rotate` themselves: minting needs no earlier key.
  A new device is never given an earlier epoch.
- **Revoked device inside a member's account:** Whenever an owner's client refreshes a co-member's
  `sealed_chain` and detects that a device previously granted the current epoch is now inactive
  (`active === false`) in that member's `sealed_chain`, the owner marks the resource locally stale
  and rotates to `epoch + 1`, wrapping grants strictly for remaining active `admin` devices across
  all active `accepted` members.

## 2. Threat model

| Party                                                                                       | Can                                                                                                                                                                                                                                                                                                                                                 | Cannot                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare, Hub, D1, R2, or Relay operator                                                  | See resource ids, member actor ids, invite emails, roles, epochs, timestamps, padded envelope sizes                                                                                                                                                                                                                                                 | Read list titles/items, calendar names/events, agent prompts/messages, or encrypted resource names                                                                                                                                                                          |
|                                                                                             | Drop, delay, or reorder ops/pokes; withhold a newer chain head until another device reconciles                                                                                                                                                                                                                                                      | Forge a member, inject a listening device, wrap valid fake keys (commitments reject), synthesize ECDSA high-S forks, or roll back pins                                                                                                                                      |
|                                                                                             | Hand an invitee their pre-wrapped invite-epoch grant at any time, even if they later decline or accept late after a newer epoch (they can read that one epoch)                                                                                                                                                                                      | Hand keys to an uninvited user, or open any epoch minted after the decline or cancel                                                                                                                                                                                        |
| Malicious Hub lying on first `/directory/lookup`                                            | Attempt email-to-account substitution on first-ever contact before any TOFU pin exists                                                                                                                                                                                                                                                              | Silently swap an already-pinned peer's `actorId` or `sealed_chain` on subsequent shares/updates (local TOFU pins fail closed)                                                                                                                                               |
| Authenticated user probing `/directory/lookup`                                              | Look up exact emails within strict per-actor limits (20/hour); if they own a resource, read the `sealed_chain` of an account they just looked up for 10 minutes, without that user being notified                                                                                                                                                   | Bulk-enumerate users, or read the `sealed_chain` of an account they neither looked up nor share, invite or are invited to share a resource with                                                                                                                             |
| Attacker with a user's Google session only                                                  | Read ciphertext or post garbage the clients reject                                                                                                                                                                                                                                                                                                  | Decrypt any resource or forge valid sender signatures (Google sign-in never unlocks device private keys)                                                                                                                                                                    |
| Malicious `viewer` member                                                                   | Decrypt content for epochs they legitimately held; wrap grants only for their own `admin` devices                                                                                                                                                                                                                                                   | Post ops/objects (server 403), poison another member's grants (server 403), or forge mutations (clients verify `senderSig` + role)                                                                                                                                          |
| Compromised `editor` member                                                                 | Read and write valid ops in current epoch, signed under their own `(account, device)`                                                                                                                                                                                                                                                               | Invite/revoke/bind/cancel users, change roles, rotate keys, transplant an owner's signed envelope onto another `objectId`/`revision`                                                                                                                                        |
| Revoked, left or demoted member (+ colluding server)                                        | Keep plaintext and keys for the epochs of their membership periods; observe `objectId` correlation within those epochs if given raw D1; with the server, serve a snapshot sealed under an epoch they could write, at a revision the client has not read, including one they sign afterwards (snapshots have no epoch floor)                         | Read envelopes sealed in any epoch minted after their removal (neither `dataKey` nor `indexKey` carries over); inject ops under an old `epoch < E` into a client that verified rotation `E` and then drained the op log; return through an invite made before their removal |
| Newly added member (+ colluding server)                                                     | Decrypt what was sealed from the first epoch of their membership period on; see the whole `share_chain` and the ciphertext and metadata of earlier activity. With a **malicious** Hub, an invitee whose epoch rotated before they accepted late (or declined) can also be handed the pre-wrapped invite-epoch grant and read that one earlier epoch | Get anything else sealed before that epoch: an honest Hub deletes and filters superseded pending grants, honest members wrap no earlier epoch to them, no key derives from another, and honest clients reject a grant for an epoch whose `roleByEpoch` lacks them           |
| Active or pending member of a resource                                                      | Read the public `sealed_chain` of every ever-accepted member, including `revoked` or `left` members who never signed an entry, with entries they add after removal                                                                                                                                                                                  | Obtain any private key, or reach through this resource the chain of an account that never joined or signed (the owner’s invite and lookup allowances aside)                                                                                                                 |
| Member who breaks their own `sealed_chain` (rollback, fork, deletion; or a Hub serving one) | Make their own ops and snapshots unavailable. If they ever signed a `share_chain` entry (the owner, or any `accept`, `decline` or `leave`), fail every load of the resource (residual 12)                                                                                                                                                           | If they never signed an entry: fail a load, get data accepted without a verified chain, or make a client relax a pin                                                                                                                                                        |
| Compromised `bot` or `recovery` device                                                      | Act only on its own account's `sealed_chain` permissions                                                                                                                                                                                                                                                                                            | Sign `share_chain` entries or receive cross-user personal `list`/`calendar` HPKE grants (restricted to `role === 'admin'`)                                                                                                                                                  |
| Older or newer Harness version                                                              | Read v1 envelopes; preserve unknown optional payload fields; safely surface unknown future major versions                                                                                                                                                                                                                                           | Crash or corrupt local state when receiving `v > 1` or `minReaderVersion > 1`                                                                                                                                                                                               |
| Misconfigured production deploy with mock env flag                                          | Fail closed: `resolveShareMockMode` throws `ShareMockProductionError` at startup/resolution                                                                                                                                                                                                                                                         | Expose fake identities, skip Google auth, or leak mock fixtures in production                                                                                                                                                                                               |

**Former members' public device keys (decided 2026-11-30):** the Hub keeps serving the `sealed_chain`
of every ever-accepted member (`share_chain` member status `accepted`, `revoked` or `left`) to
active and pending members of that resource, so their older ops stay verifiable even if they never
signed a `share_chain` entry. The chain holds public keys, device roles and status, and scope ids
and commitments; it holds no private or resource key and gives the former member nothing. A former member loses their
own access to other members' chains unless another relationship allows it.

**A chain that cannot be verified:** clients fetch the chains of accounts that signed `share_chain`
entries first, and these fail closed. Every other chain (an ever-accepted member who never signed,
or a granted device owner who never signed) is fetched on its own. If it is missing (`NOT_FOUND`)
or fails trust checks (`CHAIN_INVALID`, `CHAIN_FORK`, `CHAIN_ROLLBACK`, or the TOFU mismatch
`PEER_PIN_MISMATCH`), the client leaves the account out, reports it in `unavailablePeers` and rejects
its ops and snapshots with `PEER_CHAIN_UNAVAILABLE`. The load still succeeds, so the owner can
revoke the account. If it holds granted devices that now cannot be checked, the resource is `stale`
for writes. Transport and rate-limit errors, and any other failure, still fail the load. No pin is
ever cleared, replaced or skipped.

**The one unwrap-and-rewrap path (`rewrapShareGrant`):** minting an epoch never unwraps anything,
because both keys are fresh random bytes. The only operation that needs an existing epoch's bytes is
enrolling a member's own new device. Fresh-only rotation was rejected for it: rotation is
owner-only, so a non-owner's new device would wait for the owner and lose the current epoch the
member is already entitled to read. The path is limited as follows, in TypeScript and Swift:

1. **Same account only.** The source grant, the target `sealed_chain` and the result name one
   account, which is an `accepted` member. It cannot change which accounts can read any epoch.
2. **Current epoch only** (`grant.epoch === chain.epoch`); no older epoch can be moved.
3. **Verified devices only.** The source and target are both active `admin` devices on that
   account's verified, pinned `sealed_chain`, and the target public key comes only from that chain,
   never from the caller, the server or the grant.
4. **Same checks as unwrap:** resource, recipient account and device, `roleByEpoch` membership and
   `shareCommitment` all pass before anything is wrapped.
5. **Raw bytes never escape.** They exist only inside the call, are zeroed in `finally` on success
   and failure, and are never returned, stored, logged or sent; only HPKE ciphertext leaves. No
   export lends raw or extractable keys to a caller; `openShareGrant` still returns
   non-extractable `ScopeKeys`.

Zeroing is best effort in managed runtimes: transient copies made by commitment hashing, WebCrypto
and `@hpke/core` are left to garbage collection.

**Residual risks accepted for v1:**

1. Metadata/traffic analysis: Hub sees the sharing graph (`actor_id`, `email`, roles, epochs,
   padded sizes, timestamps).
2. First-contact directory trust: Without QR/out-of-band fingerprint verification (explicitly
   disallowed by Daniel's no-QR/no-codes rule), first-ever email resolution trusts Hub + Google
   verified-email binding; subsequent interactions are protected by local TOFU pinning of
   `(email_normalized -> actorId)` and `(actorId -> sealed_chain pin)`.
3. Web trust boundary: Web Hub trusts Hub-served JS bundles (mitigated by native Mac/iPhone apps
   and Subresource Integrity).
4. Invite-epoch window: a pre-bound invitee's period starts at the invite's epoch, so they can read
   what was sealed in it before they accepted. An honest Hub withholds the grant until accept, and
   deletes it once a newer epoch is minted while they are pending. A malicious server can hand it
   over at any time, even to someone who then declines or accepts late after a rotation. They can
   read only that epoch.
5. Historical-replay server ordering: a client raises its op floor only to an epoch it had verified
   **before** a fetch that then drained the log (section 4 rule 4), so the floor trails a rotation by
   one drained read. Until then, and on a brand-new device's initial catch-up, a malicious server
   colluding with a revoked `editor` can add or rewrite `epoch < E` ops. After that, newly arriving
   `epoch < E` ops are rejected.
6. Partition/fork visibility: A malicious server that forks a `share_chain` can partition two
   devices until one observes a conflicting head, at which point pinning detects the fork.
7. Unrotated removal: after `leave` or a non-atomic removal, the removed party still holds the
   current epoch. Synced honest clients seal nothing while `stale`, but a client that has not yet
   seen the entry can, until the owner rotates.
8. Directory privacy: the pre-invite chain read (needed to store a pre-bound invite atomically) and
   the former-member rule above reveal device ids, public keys and device-chain activity.
9. History visible as metadata: a new member sees earlier `share_chain` entries (including invite
   emails) and the Hub returns earlier ciphertext they cannot open.
10. A current member can always copy what they can read. Cryptography does not stop a modified
    client from handing old plaintext or keys to someone else.
11. Old-epoch snapshots: snapshots have no epoch floor, because a legitimate snapshot may stay under
    an older epoch until rewritten. Clients still require the sender to be `owner` or `editor` in
    `roleByEpoch[header.epoch]` and a revision no lower than the last one read for that `objectId`.
    A malicious Hub with a revoked or demoted former `editor` can therefore serve an old-epoch
    snapshot the client has not read at that revision, including one forged after removal with a
    higher revision. Preferring the highest `(epoch, revision)` per logical id (section 8) limits
    this only where the client also sees a newer-epoch snapshot.
12. Signer chains fail closed: a missing, forked or rolled-back chain of any account that signed a
    `share_chain` entry (including a former member's `accept`, `decline` or `leave`) still fails
    every load. Follow-up, not in v1: cache the last verified signer chains, and let a leaver's
    chain-breaking be recovered by a `leave`-then-revoke-device path.
13. Skipped ops: an op rejected with `PEER_CHAIN_UNAVAILABLE` is consumed by the read cursor. Holding
    it would let one dead chain stop all later ops. If that chain becomes available again, this
    device does not re-read the op through its stored cursor; a Hub that withholds a chain for a
    while can cause this, as it can already drop ops.
14. Two or more `accepted` members whose chains cannot be verified still block every mint, including
    revoking one of them, because each remaining member's chain is needed to wrap the new epoch.
    Follow-up, not in v1.
15. Alias invites after removal: an invite to an email the chain cannot link to the removed account
    stays `pending`. It can never re-admit them or give them a key, but while it is live and
    addressed to them they have a pending invitee's access (the `share_chain` and the chain read
    rule) until the owner cancels it; once accepted awaiting keys it does not expire.

## 3. Cryptography

No home-made crypto. Every primitive matches [sealed-account-sync.md](./sealed-account-sync.md)
and interoperates byte-for-byte between TypeScript (`@hpke/core` pinned `1.10.1` + WebCrypto) and
Apple platforms (`CryptoKit.HPKE` + Secure Enclave / Keychain P-256).

| Artifact                 | Algorithm / Construction                                                                                                                                                               | Purpose                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Device KEM key           | P-256 ECDH (`SealedDeviceKeys.kem`), Secure Enclave / Keychain / WebCrypto non-extractable                                                                                             | Unwraps cross-user HPKE resource key grants                                             |
| Device signing key       | P-256 ECDSA SHA-256 (`SealedDeviceKeys.signing`), canonical **low-S** raw `r‖s` (64 bytes, `1 <= r < n`, `1 <= s <= floor(n/2)`)                                                       | Signs `share_chain` and `ShareEnvelope` without signature malleability                  |
| Resource symmetric keys  | Fresh random 32-byte `dataKey` **and** 32-byte `indexKey` for every `(resourceId, epoch)` (16-byte random `resourceId`)                                                                | Seals ops, snapshots, and metadata via `sealedRecord`                                   |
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
  `sealed-account-sync.md`), after which another `admin` device of the same member rewraps the
  current epoch for it, or the owner rotates (section 1, Devices).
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
3. **Entry authorization rules.** An entry **mints an epoch** when it is a `rotate` or carries
   `nextCommitment`. Minting advances `epoch` by exactly `1`, records the commitment, applies the
   entry's member change first, snapshots `roleByEpoch[epoch + 1]` for exactly the members then
   `accepted`, sets `joinedAtEpoch = epoch + 1` on any of them still `null`, and clears
   `stale`. Earlier snapshots never change. `roleByEpoch[e]` therefore names only accounts whose
   membership period covers epoch `e`. `members` gains a record only through `create`, `accept` or
   `bind` (`invite`, `decline` and `cancel` never add or change one), so status `accepted`,
   `revoked` or `left` means **ever accepted**.
   - `create` (`seq = 0`, `prev = ""`): sets `kind` (`'list' | 'calendar' | 'calendar-event' |
'agent-channel'`), sets `ownerAccount = byAccount`, adds owner as `accepted` with role
     `'owner'` and `joinedAtEpoch = 0`, records epoch `0` `shareCommitment`, initializes
     `roleByEpoch[0][byAccount] = 'owner'`.
   - `invite`: signed only by `owner`; adds a `pending` invite `{ inviteId, email, account: string
| null, role: 'editor' | 'viewer', grantEpoch, createdAtSeq }`. It is invalid for an `accepted`
     account, or for an account another `pending` invite names. **Pre-bound** (`account !== null`):
     `nextCommitment` is required, `grantEpoch = epoch + 1`, and the entry mints that epoch (the
     invitee is not yet in its snapshot). **Unbound** (`account === null`): `nextCommitment` is
     forbidden, `grantEpoch = null`, and no epoch is minted.
   - `bind`: signed only by `owner`; binds a verified `account` to a `pending` email invite
     (`account === null`) after the invitee enrolls and accepts on Hub. `nextCommitment` is
     required: the member becomes `accepted`, then the epoch is minted, so the new snapshot
     includes them. It is invalid if the account is already `accepted`, if another `pending`
     invite names it (the owner cancels that one first), or if the invite predates the account's
     last removal.
   - `accept`: signed by the invited `account` (when `invite.account === byAccount` was pre-bound
     at invite time and invite is `pending`); transitions member to `accepted`. If
     `invite.grantEpoch === epoch`, records their role in `roleByEpoch[epoch]` with
     `joinedAtEpoch = epoch`. Otherwise the accept is **late**: `joinedAtEpoch = null`, no
     `roleByEpoch` entry, and `stale = true` until a later entry mints an epoch. It is invalid if the
     account is already `accepted` or the invite predates the account's last removal.
   - `decline`: signed by the invited `account` (when `invite.account === byAccount` and invite is
     `pending`); transitions invite to `declined` and sets `stale = true` (because grants were
     pre-wrapped).
   - `cancel`: signed only by `owner` on a `pending` invite; transitions invite to `cancelled`. If
     `invite.account !== null`, it mints an epoch with `nextCommitment`, else sets
     `stale = true`. An unbound cancel carries no `nextCommitment` and changes no key state.
   - `role`: signed only by `owner`; updates an `accepted` non-owner member between `'editor'` and
     `'viewer'`. Demoting `'editor' -> 'viewer'` mints an epoch with `nextCommitment`, else sets
     `stale = true`. A promotion mints nothing. Without a mint, `role` never adds a
     `roleByEpoch` entry: a promotion updates an existing current-epoch entry, and a demotion
     leaves the snapshot unchanged so ops already sealed stay verifiable.
   - `revoke`: signed only by `owner`; marks an `accepted` non-owner member `revoked`. It mints an
     epoch with `nextCommitment`, else sets `stale = true` until `rotate`. It sets
     `lastRemovedSeq` and cancels pending invites (below).

   - `leave`: signed by an active non-owner `accepted` member (`byAccount === member`); marks them
     `left` and sets `stale = true` until `owner` appends `rotate`. A leaver never mints keys. It
     sets `lastRemovedSeq` and cancels pending invites (below).
   - `rotate`: signed only by `owner`; `epoch` MUST be the current epoch plus `1`; always mints
     with the new `shareCommitment`.
   - **One live way in:** a non-null `account` is named by at most one `pending` invite, and an
     `accepted` account cannot be invited, bound or accepted again. Each invite records
     `createdAtSeq` (its entry's `seq`). Each member records `lastRemovedSeq` (the `seq` of its
     latest `revoke` or `leave`, else `null`), which survives re-admission. `accept` and `bind` are
     invalid when the account has `lastRemovedSeq !== null` and
     `invite.createdAtSeq < lastRemovedSeq`. This covers invites to email aliases that the chain
     cannot link to the account. Violations fail with `CHAIN_INVALID`.
   - **Removal cancels invites:** `revoke` and `leave` move to `cancelled` every `pending` invite
     bound to the removed account, and every `pending` unbound invite sent to one of its known
     emails (its member email, and the email of every invite naming the account). The cancellation
     itself mints nothing and adds no stale flag.

4. **Rollback & fork protection:** Clients pin `(seq, head)` per `resourceId` and refuse shorter
   or conflicting chains.
5. **Stale-write guard:** When `stale === true` (after `leave`, `decline`, a late `accept`,
   non-atomic `cancel`/`role`/`revoke`, or detected peer `admin` device revocation), clients refuse
   to seal new writes until an active `admin` device of the `owner` mints a newer epoch.

### Minting an epoch (every membership change)

1. The owner's client generates a **fresh random** 32-byte `dataKey` **and** a fresh random 32-byte
   `indexKey` for `epoch + 1` of the same `resourceId`. Nothing is copied or derived from an
   earlier epoch, so minting needs no earlier key and unwraps nothing.
2. Owner signs the entry carrying `nextCommitment = shareCommitment(resourceId, epoch + 1,
newDataKey, newIndexKey)` (`rotate` names it `commitment`): one atomic chain step.
3. Owner wraps HPKE grants for `epoch + 1` strictly for active `admin` devices of the members who
   are `accepted` after that entry, plus the invitee of a pre-bound `invite` (never a removed
   member, another pending invitee, or a revoked, `bot` or `recovery` device), then zeroes the
   raw keys. An `accepted` member with no active `admin` device is skipped.
4. Hub validates `seq`/`prev`, `byAccount === session.actor.id`, and `owner` role, atomically
   stores the chain entry + updates `share_members` + updates `share_resources.current_epoch` +
   stores new grants, closes the invites the entry cancelled, deletes superseded pending-invite
   grants (section 5), and pokes all remaining
   members' `AccountSyncObject`s.
5. Members verify the new chain head, unwrap `epoch + 1`, verify `shareCommitment`, and resume
   writing on `epoch + 1`. Historical `epoch < E` ops remain verifiable against
   `roleByEpoch[op.epoch]` by those who hold that epoch, while Hub rejects any new writes with
   `header.epoch !== current_epoch` and clients reject newly arriving ops with `header.epoch < E` once
   their op floor reaches `E` (section 4 rule 4). Snapshots have no epoch floor.

**Why `indexKey` is not retained** (unlike personal sync in `sealed-account-sync.md`): keeping it
would hand an earlier key to every later joiner, let a removed member compute later object ids,
and force every rotation to unwrap the old key. The consequence is that a snapshot's `objectId`
(`HMAC(indexKey, kind ‖ 0 ‖ localId)`) is stable **only within one epoch** (section 8).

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
   - If the verified peer chains hold none for `senderAccount`, reject with
     `PEER_CHAIN_UNAVAILABLE`.
   - **Ops:** reject a newly arriving op whose `header.epoch < minAcceptedEpoch`. The client pin
     stores `chainEpoch` (the epoch of the last verified chain) and reads it **before** `getOps`.
     When a page drains (`more` false) with no held op, it sets
     `minAcceptedEpoch = max(old floor, pre-fetch chainEpoch)`, never the epoch of the chain loaded
     after the fetch. The Hub accepts ops only at its current epoch, so every honest op older than a
     pre-fetch epoch was already in the drained log, while an op posted just before a rotation that
     landed between the fetch and the load stays readable.
   - **Snapshots:** the op floor is **not** applied. Require the `roleByEpoch[header.epoch]` role
     above and a monotonic revision: reject `revision < lastSeenRevision` for the same `objectId`
     (an equal revision is nothing new). See residual 11.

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
typed endpoints so `share_chain` and D1 projection tables never diverge. Every endpoint whose entry
mints an epoch (pre-bound `invite`, `bind`, `rotate`, and `cancel`, `role` or `revoke` with
`nextCommitment`) stores entry, `current_epoch` and grants in that one batch. A pre-bound invite
and a `bind` without a grant for the invitee are rejected; an unbound invite with grants is too.
Before storing any entry, the Hub replays the stored chain through `shareChainApply` and applies the
new entry to it, so an invalid transition (such as an invite made before a removal) never enters a
chain. Invite rows follow the result: those the entry cancelled, including by `revoke` or `leave`,
are closed in the same batch.

**Grant storage rule (Hub and `ShareMockHub`):** a grant is stored only if its `epoch` equals the
resource's `current_epoch` **after** the same request. Grants travel with an entry only when that
entry mints an epoch (or creates the resource); each recipient must then be `accepted` after the
transition, or be the invitee of **this** pre-bound `invite`. Another pending invitee is refused.
The standalone `POST .../grants` is self-only (`recipientAccount === session.actor.id`, caller
`accepted`) for every role, the owner included. First write wins per `(resource, epoch, account,
device)`. When an entry mints an epoch (`invite`, `bind`, `revoke`, `cancel`, `role` or `rotate`),
the same batch deletes every older grant whose recipient is not in `roleByEpoch[grant.epoch]` (a
pre-wrapped grant of a still-pending invitee). `GET .../grants` returns a grant only if
`roleByEpoch[grant.epoch]` includes the caller, with `roleByEpoch` taken from that replay. So a late
accepter never receives the superseded invite-epoch key. This is defence in depth: the Hub is
untrusted, and clients enforce epoch membership from `roleByEpoch` and the commitments.

**Chain read rule:** `GET /api/share/v1/directory/chain/:actorId` serves `:actorId`'s public
`sealed_chain` when any of these holds, and otherwise answers `403`:

1. the caller is `:actorId`;
2. both are `accepted` members of one resource;
3. the caller owns a resource with a live invite for `:actorId`;
4. the caller is an active or live-pending member of a resource where `:actorId` signed a
   `share_chain` entry, or was **ever accepted** (now `accepted`, `revoked` or `left`);
5. the caller owns at least one resource and had a successful directory lookup of `:actorId` in the
   last 10 minutes (kept in `hub_rate_limits` as `share-peer:${caller}:${actorId}`; no new table).

| Endpoint                                                    | Auth / Role                        | Purpose                                                                                                                                 |
| ----------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/share/v1/directory/register`                     | Verified Google user               | Upserts caller's `(actor_id, email_normalized, display_name)` from `session.actor`                                                      |
| `GET /api/share/v1/directory/lookup?email=...`              | Verified Google user (20/hr limit) | Resolves email to `{ found, actorId, displayName }` (no chain or devices returned); a hit opens the 10-minute pre-invite chain read     |
| `GET /api/share/v1/directory/chain/:actorId`                | Chain read rule above              | Returns `:actorId`’s public `sealed_chain` entries, including those of ever-accepted former members, for key and revocation checks      |
| `POST /api/share/v1/resources`                              | Verified Google user               | Creates shared resource, stores genesis `share_chain` entry + initial owner grants                                                      |
| `GET /api/share/v1/resources?kind=&cursor=&limit=`          | Verified Google user               | Paged list of resources where caller is active `accepted` member (metadata only)                                                        |
| `GET /api/share/v1/resources/:id/chain?after=N`             | Active or pending member           | Reads append-only `share_chain` entries (200 per page)                                                                                  |
| `POST /api/share/v1/resources/:id/chain`                    | `owner` (`bind` / `rotate` only)   | Appends signed `bind` or `rotate` entry with its new epoch’s grants (`seq`/`prev` + `byAccount` checked)                                |
| `POST /api/share/v1/resources/:id/invites`                  | `owner`                            | Invites by email (`editor`/`viewer`), stores `invite` chain entry (pre-bound: plus new epoch and grants, atomically), rings invitee     |
| `POST /api/share/v1/resources/:id/invites/:inviteId/cancel` | `owner`                            | Cancels pending invite (also an expired one) + stores `cancel` chain entry (+ optional atomic epoch grants)                             |
| `GET /api/share/v1/invites`                                 | Verified Google user               | Lists pending incoming invites matching caller's `actorId` or verified `email`                                                          |
| `POST /api/share/v1/invites/:inviteId/accept`               | Invited user                       | Marks invite accepted (or awaiting keys), appends optional `accept` entry, rings owner (who rotates after a late accept)                |
| `POST /api/share/v1/invites/:inviteId/decline`              | Invited user                       | Marks invite declined, appends optional `decline` entry, rings owner to rotate                                                          |
| `POST /api/share/v1/resources/:id/members/:acct/role`       | `owner`                            | Updates member role (`editor`/`viewer`) with `role` chain entry (+ optional rotation)                                                   |
| `POST /api/share/v1/resources/:id/members/:acct/revoke`     | `owner`                            | Revokes member + stores rotated epoch chain entry + new grants for remaining members                                                    |
| `POST /api/share/v1/resources/:id/leave`                    | Non-owner active member            | Marks member `left`, appends `leave` chain entry, rings owner to rotate                                                                 |
| `POST /api/share/v1/resources/:id/grants`                   | Any `accepted` member, self only   | Stores opaque HPKE grants of the current epoch for the caller’s own newly enrolled devices                                              |
| `GET /api/share/v1/resources/:id/grants?device=ID`          | Active `accepted` member           | Returns HPKE grants for caller's `(actorId, device)`, only for epochs whose `roleByEpoch` includes the caller (gated: `pending` -> 403) |
| `POST /api/share/v1/resources/:id/ops`                      | `owner` or `editor` (`viewer`→403) | Appends sealed op envelopes (batch ≤ 64, op ≤ 256 KiB, total ≤ 1 MiB); checks `header.scopeId` & `header.epoch === current_epoch`       |
| `GET /api/share/v1/resources/:id/ops?after&limit`           | Active `accepted` member           | Reads paged encrypted op log (up to 200 entries / 2 MiB)                                                                                |
| `PUT /api/share/v1/resources/:id/objects/:objId`            | `owner` or `editor` (`viewer`→403) | Upserts newest revision encrypted snapshot (inline ≤ 32 KiB, R2 ≤ 4 MiB; checks `header.epoch === current_epoch`; 409 stale)            |
| `GET /api/share/v1/resources/:id/objects/:objId`            | Active `accepted` member           | Reads encrypted snapshot (`X-Sealed-Revision` header)                                                                                   |
| `GET /api/share/v1/resources/:id/objects?after=N`           | Active `accepted` member           | Lists changed object ids since resource change counter `N`                                                                              |

## 6. Permissions matrix

| Action                                                              | `owner` | `editor` | `viewer` | `pending` | `revoked` / `left` |
| ------------------------------------------------------------------- | ------- | -------- | -------- | --------- | ------------------ |
| Read chain / metadata                                               | Yes     | Yes      | Yes      | Yes       | No (403)           |
| Read grants / ops / snapshots                                       | Yes     | Yes      | Yes      | No (403)  | No (403)           |
| Post ops / put snapshots (at `current_epoch` only)                  | Yes     | Yes      | No (403) | No (403)  | No (403)           |
| Wrap grants for own newly enrolled `admin` device (current epoch)   | Yes     | Yes      | Yes      | No (403)  | No (403)           |
| Wrap grants for others (only with an epoch-minting entry or create) | Yes     | No (403) | No (403) | No (403)  | No (403)           |
| Invite / bind / cancel / change role / revoke / rotate              | Yes     | No (403) | No (403) | No (403)  | No (403)           |
| Leave resource                                                      | No      | Yes      | Yes      | No        | No                 |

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

Every child feature must also handle per-membership-period epochs:

- **A new member sees nothing sealed before they joined**, including earlier `*.meta` snapshots
  such as a list or calendar name. No shared layer re-publishes old content. Whether a child
  re-publishes any current state under a newer epoch discloses it to new members, so that is an
  explicit product decision of the child item, never a default.
- **Snapshot `objectId`s differ per epoch.** Carry the logical id inside the encrypted payload and,
  when several snapshots name one logical id, take the highest `(epoch, revision)`.
- Ops and snapshots from before the member joined show as unavailable (`GRANT_INVALID`); treat that
  as expected, not as corruption.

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
2. **Contracts written by Claude Sonnet 5.5** (full `wantedContract`, explicit
   `verificationFiles`, and declared `check.argv`).
3. **One independent review pass per contract by a separate Claude Sonnet or Opus reviewer**, never
   the writing session, recorded on `yh3h0t` before any module build begins.
4. **Module builds by Claude Haiku 5.5 through the one pipeline command** owned by `cej0t1`
   (`scripts/contract-pipeline/hard-run.sh`), in **batches of at most 10 modules**, with no
   coordinator session and no hand-coordinated jobs. Each module ships its tests and verification
   output, and its token usage and pass or fail are recorded. Modules already built before this
   rule keep the builder receipts recorded on `yh3h0t`.
5. **Integration, relevant tests only, PR merges, and rollout** (web -> Mac -> iPhone direct
   install).

### Wave 1 — Crypto & protocol core (`packages/remote`)

| #   | Module ID                                          | Primary file(s)                                                                             | Owns                                                                                       |
| --- | -------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1   | `remote.model.networking-security-share-types`     | `packages/remote/src/models/networking-security/Share.types.ts`                             | Core share resource, membership, chain, grant, envelope, and peer pin types                |
| 2   | `remote.model.networking-security-share-transport` | `packages/remote/src/models/networking-security/ShareTransport.types.ts`                    | `ShareTransportPort`, Hub wire request/response types, and mock config types               |
| 3   | `remote.model.networking-security-share-error`     | `packages/remote/src/models/networking-security/ShareError.ts`                              | Typed `ShareError` + `ShareMockProductionError` with machine-readable error codes          |
| 4   | `remote.function.networking-security-share-perms`  | `packages/remote/src/utils/networking-security/sharePermissions.ts`                         | Role rank (`owner`/`editor`/`viewer`) and action permission matrix                         |
| 5   | `remote.function.networking-security-share-mock`   | `packages/remote/src/utils/networking-security/shareMockGuard.ts`                           | `HARNESS_SHARE_MOCK=1` switch + fail-closed production guard                               |
| 6   | `remote.function.networking-security-share-ecdsa`  | `packages/remote/src/utils/networking-security/shareEcdsaLowS.ts`                           | Canonical P-256 low-S normalization & verification helper (eliminates malleability)        |
| 7   | `remote.function.networking-security-share-entry`  | `packages/remote/src/utils/networking-security/shareChainEntry.ts`                          | Canonical JSON, `share_chain` low-S ECDSA sign/verify, entry hash, and `shareCommitment`   |
| 8   | `remote.function.networking-security-share-apply`  | `packages/remote/src/utils/networking-security/shareChainApply.ts` + `shareChainInvites.ts` | Pure state transitions for all 10 `share_chain` entry types + membership-period epochs     |
| 9   | `remote.function.networking-security-share-chain`  | `packages/remote/src/utils/networking-security/shareChain.ts`                               | Full `share_chain` verifier: historical vs live `admin` device checks, pins, stale flags   |
| 10  | `remote.function.networking-security-share-grant`  | `packages/remote/src/utils/networking-security/shareGrant.ts`                               | `admin`-only HPKE grant wrap/unwrap + commitment checks + current-epoch self-device rewrap |
| 11  | `remote.function.networking-security-share-env`    | `packages/remote/src/utils/networking-security/shareEnvelope.ts`                            | Detached-body low-S signed `ShareEnvelope` seal/open + `objectId`/`revision`/epoch/v>1     |
| 12  | `remote.script.share-vectors`                      | `packages/remote/scripts/share-vectors.ts`                                                  | Deterministic cross-platform vectors (`test/support/share-vectors.json`) for TS & Swift    |

### Wave 2 — Mock mode, client service & device keystores (`packages/remote`, `packages/hub`, `packages/desktop`)

| #   | Module ID                                             | Primary file(s)                                                                               | Owns                                                                                     |
| --- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 13  | `remote.function.networking-security-share-fixtures`  | `packages/remote/src/services/networking-security/share-client-service/shareMockFixtures.ts`  | Deterministic fake identities (`alice`/`bob`/`carol`) + all security failure fixtures    |
| 14  | `remote.service.networking-security-share-mock-hub`   | `packages/remote/src/services/networking-security/share-client-service/ShareMockHub.ts`       | Deterministic in-memory `ShareTransportPort` relay enforcing Hub roles & zero-fetch      |
| 15  | `remote.function.networking-security-share-http-call` | `packages/remote/src/services/networking-security/share-client-service/shareHttpRequest.ts`   | Authenticated HTTP request helper (`X-Harness-Device`, error mapping, response parsing)  |
| 16  | `remote.service.networking-security-share-http`       | `packages/remote/src/services/networking-security/share-client-service/ShareHttpTransport.ts` | Real `ShareTransportPort` adapter speaking `/api/share/v1/*`                             |
| 17  | `remote.function.networking-security-share-trust`     | `packages/remote/src/services/networking-security/share-client-service/sharePeerTrust.ts`     | TOFU email->actor & `sealed_chain` pinning + peer device revocation detection            |
| 18  | `remote.function.networking-security-share-members`   | `packages/remote/src/services/networking-security/share-client-service/shareMembership.ts`    | Membership flows, each key-access change minting a fresh epoch; self-device grant rewrap |
| 19  | `remote.service.networking-security-share-client`     | `packages/remote/src/services/networking-security/share-client-service/ShareClientService.ts` | Thin facade (`<=120` class lines) + `packages/remote/src/index.ts` exports               |
| 20  | `hub.function.networking-security-share-web-keys`     | `packages/hub/src/utils/networking-security/shareWebKeyStore.ts`                              | Non-extractable WebCrypto P-256 `SealedDeviceKeys` store in IndexedDB                    |
| 21  | `desktop.adapter.networking-security-share-mac-keys`  | `packages/desktop/src/adapters/networking-security/ShareMacKeyStoreAdapter.ts`                | Mac OS Keychain (`safeStorage` `0600` sealed file, re-imported non-extractable)          |

### Wave 3 — Hub backend & Relay live pokes (`packages/hub`, `packages/relay`)

| #   | Module ID                                          | Primary file(s)                                                                  | Owns                                                                                                                             |
| --- | -------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 22  | `hub.migration.shared-resources`                   | `packages/hub/db/migrations/0010-shared-resources.sql`                           | Reversible D1 schema for directory, resources, chains, members, invites, grants, ops, objects                                    |
| 23  | `relay.service.networking-security-sync-http`      | `packages/relay/src/lib/networking-security/sync/{SyncHttp,syncWire}.ts`         | Add `share-ops`/`share-objects`/`share-chain` pokes, `share` topic, `scopesPerSocket=256`                                        |
| 24  | `hub.function.networking-security-share-http`      | `packages/hub/src/routes/api/share/{shareHttp,shareStore}.ts` + `syncAccount.ts` | Problem responses, header/id checks, shared D1 membership/chain helpers, `ringAccount`                                           |
| 25  | `hub.function.networking-security-share-directory` | `packages/hub/src/routes/api/share/shareDirectory.ts`                            | `/directory/register`, 20/hr rate-limited `/directory/lookup`, `/directory/chain/:actorId` (section 5 chain read rule)           |
| 26  | `hub.function.networking-security-share-resources` | `packages/hub/src/routes/api/share/shareResources.ts`                            | Create/list resources (paged + `?kind=`) and read/append `share_chain` (`bind`/`rotate`)                                         |
| 27  | `hub.function.networking-security-share-invites`   | `packages/hub/src/routes/api/share/shareInvites.ts`                              | Create email invites, cancel, list incoming invites, accept, decline                                                             |
| 28  | `hub.function.networking-security-share-members`   | `packages/hub/src/routes/api/share/shareMembers.ts`                              | Role changes, atomic revoke+rotate, leave                                                                                        |
| 29  | `hub.function.networking-security-share-grants`    | `packages/hub/src/routes/api/share/shareGrants.ts`                               | Self-only standalone grant storage, superseded-grant deletion and `accepted`-gated, `roleByEpoch`-filtered retrieval (section 5) |
| 30  | `hub.function.networking-security-share-ops`       | `packages/hub/src/routes/api/share/shareOps.ts`                                  | Encrypted op log append (`owner`/`editor`, `current_epoch` check) and paged read                                                 |
| 31  | `hub.function.networking-security-share-objects`   | `packages/hub/src/routes/api/share/shareObjects.ts`                              | Encrypted snapshot PUT/GET/list (inline ≤ 32 KiB, R2 `share/` ≤ 4 MiB, `current_epoch`, 409)                                     |
| 32  | `hub.function.networking-security-share-policy`    | `packages/hub/src/routes/api/share/sharePolicy.ts` + `v1/[...path]/+server.ts`   | Route dispatcher, verified Google session (`emailVerified`), `X-Harness-Device`, SvelteKit handler                               |

### Wave 4 — Apple Swift parity & end-to-end proof (`packages/desktop/ios`, `packages/remote`, `packages/hub`)

| #   | Module ID                          | Primary file(s)                                                                            | Owns                                                                                      |
| --- | ---------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| 33  | `ios.sealed.share-chain`           | `packages/desktop/ios/App/App/Sealed/Share{Permissions,EcdsaLowS,Chain}.swift`             | Swift low-S ECDSA, `share_chain` verification & permissions parity                        |
| 34  | `ios.sealed.share-grant-envelope`  | `packages/desktop/ios/App/App/Sealed/Share{Grant,Envelope}.swift` + `Checks/SealedInterop` | Swift CryptoKit HPKE grant + detached-body envelope verified against `share-vectors.json` |
| 35  | `remote.test.share-zero-plaintext` | `packages/remote/test/share-zero-plaintext.test.ts`                                        | Recording-server zero-plaintext canary proof + tamper/mutant security suite               |
| 36  | `hub.test.share-api-workerd`       | `packages/hub/test/share-api-workerd.test.ts`                                              | Local Workerd/Miniflare integration proof of all `/api/share/v1/*` endpoints & roles      |

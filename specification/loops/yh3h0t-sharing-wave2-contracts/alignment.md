#14 wantedContract.exports (shareMockHubFixture): BOB/CAROL device id fill bytes 0xb2/0xc3 changed to 0xb1/0xc1 to match the #13 identities (seam with #13)
#14 wantedContract.invariants (shareMockHubGrants): grant writes changed from last-write-wins to first-write-wins; `stored` count unchanged (seam with #22)
#14 states.role-matrix-leave-rotate: added an assert that a second grant for the same key does not replace the first (seam with #22)
#16 wantedContract.invariants (reply shapes): X-Sealed-Revision accepts 1-16 digits, still a safe integer, so every revision #15 returns is readable (seam with #15)
#16 states.malformed-replies: rejected value '1234567890123456' (a safe integer) replaced by unsafe '9007199254740992' and 17-digit '12345678901234567' (seam with #15)
#16 states.grant-op-object-routes: added accepted revision boundary 9007199254740991 (seam with #15)
#16 wantedContract.invariants (module 15 decision): noted that the two ShareHttpCall types differ on purpose and the adapter is recorded in #19 (seam with #15, #19)
#19 wantedContract.invariants (new HTTP wiring entry): the composition root builds ShareHttpSend from shareHttpRequest/shareHttpTextRequest; exact types and code given (seam with #15, #16)
#19 wantedContract.exports (ShareClientLookupPeer): removed the claim that #17 exports a pinned lookup; it is built from assertSharePeerEmail (seam with #17)
#19 wantedContract.invariants (peer trust): exact adapters from #17 to verifiedPeerChains, lookupPeer and ShareMembershipPeers (seam with #17, #18)
#19 wantedContract.invariants (#18 shape): exact function names, inputs and context; fixed the wrong claim that #18 binds verifiedPeerChains/lookupPeer; recorded the raw-key gap (seam with #18)
#19 wantedContract.invariants (grantedDevices decision): the record is kept by the composition root; #17 and #18 export no such source (seam with #17, #18)
#19 wantedContract.exports (ShareClientGrantedDevices): pending invitees are listed only while their invite is unexpired (seam with #14)
#19 wantedContract.exports (src/index.ts): also type-export sharePeerTrust.types, which sharePeerTrust.ts does not re-export (seam with #17)
#19 wantedContract.invariants (load step 5): extra chains only for accepted members, and only when the caller is accepted; otherwise #14 answers FORBIDDEN and every load fails, e.g. after revoking a bound member who never signed (seam with #14)
#19 states.load-verifies-and-pins: added revoked-non-signer and pending-caller cases (seam with #14)
#19 wantedContract.invariants (read ops, get snapshot): a record version byte above 1 gives UNSUPPORTED_VERSION, not ENVELOPE_INVALID (seam with #13)
#19 states.read-ops-reports-rejections, states.snapshot-get-guards: added a future-record-version case to each (seam with #13)
UNRESOLVED: (1) BLOCKS real membership use: #18 needs RawScopeKeys for invite, bind, cancel, role, revoke, rotate and grant wrap, but #19 zeroes them at creation and Wave 1 openShareGrant returns only non-extractable ScopeKeys; the keystores #20/#21 hold device keys only. The modules still build and test separately. Recommended: a separately reviewed Wave 1 grant (#10) function that unwraps the device's own grant to RawScopeKeys after the same chain and commitment checks, used briefly and then zeroed; do not weaken #19's zeroing rule. (2) No section 9 module owns or tests the composition root: the HTTP, peer-trust, membership, grantedDevices and mock/real wiring exists only as #19 doc invariants, so integration needs its own contract or tests. (3) A revoked or left member who never signed an entry (for example a bound invitee) has no chain readable under #14, so #19 rejects that member's older ops, although spec section 3 expects old-epoch ops to stay verifiable; rejected ops are also consumed by the cursor. The real Hub directory module (#25) must also serve former signers' chains, as #14 rule (d) does, or loads will fail after a revoke; whether it may serve former non-signers needs a security decision.

## Round 2

#19 wantedContract.exports (ShareClientGrantedDevices): pre-bound pending invitees are listed only while the signed invite entry is under 29 days old, replacing the copy of the Hub's "unexpired" test (finding 1; seam with #14)
#19 wantedContract.invariants (new, invite expiry): 29-day cutoff read from the signed entry's `at`; drop the invitee, run cancelShareInvite, and do not publish or put while a due invite is pending (finding 1; seam with #14, #18)
#18 wantedContract.invariants (new, invite expiry): no age check in the module; cancel must work after Hub expiry without listInvites or the cancelled invitee's chain (finding 1; seam with #19; state cancel-prebound-rotates-unbound-does-not already asserts the chain part)
#14 wantedContract.invariants (cancelInvite): cancel after expiry is required; future #27 must use a 30-day TTL on its own clock, never shorter, and accept that cancel (finding 1; seam with #19)
#14 states.unbound-bind-and-expiry: added a pre-bound expired case (peer chain FORBIDDEN, atomic cancel and rotate still succeeds) (finding 1; seam with #18, #19)
#19 wantedContract.invariants (read ops, per op): a record version byte above 1 marks the op as held (finding 2; seam with #13)
#19 wantedContract.invariants (read ops pin): any held op stops opCursor before it and blocks the minAcceptedEpoch advance; only other rejections are consumed (finding 2; seam with #13)
#19 states.read-ops-reports-rejections: added opCursor and minAcceptedEpoch asserts, first-op and second-op cases (finding 2; seam with #13)
#16 wantedContract.invariants (numeric bounds): listResources limit changed from 1..200 to 1..100; future #26 must match, default 100; getOps stays 1..200 (finding 3; seam with #14)
#16 states.directory-resource-routes: listResources sample limit 200 changed to 100 (finding 3; seam with #14)
#16 states.argument-bounds: rejected listResources limit 201 changed to 101; accepted bounds now named per method (finding 3; seam with #14)
#14 wantedContract.invariants (listResources): noted the shared 1..100 bound and the same requirement for future #26 (finding 3; seam with #16)
#19 wantedContract.invariants (grantedDevices decision): for resources not owned, return {} or accepted members only (the latter only while the caller is accepted), never a pending invitee (finding 4; seam with #14)
#19 wantedContract.invariants (peer trust): peers.resolveEmail returns null for a missing or empty actorId (finding 5; seam with #17, #18)
#14 wantedContract.invariants (grant writes): future #29 must return the accepted count in `stored`, not the inserted-row count (finding 6; seam with #22)
ROUND2 UNRESOLVED: The six findings are addressed in the contracts, with these limits. (a) The spec was not edited (the repo is read-only in this pass): section 1 steps 5 and 7 still need the 29-day owner cancel recorded. (b) The expiry cancel needs RawScopeKeys, so it depends on original UNRESOLVED (1); until that is settled it cannot run in production, and under the new rule the owner must not publish or put on a resource with a due invite. (c) Expiry still adds no chain entry, so if the owner is offline past the cutoff, accepted editors can keep writing in the current epoch, protected only by Hub gating, until the owner cancels; closing this needs a spec or security decision. (d) The expiry rule is composition-root behaviour that no module tests (original UNRESOLVED (2)). The three original UNRESOLVED items were not attempted.

## Round 3 (membership-period epochs, 2026-12-01; written by Claude Sonnet 5.5; reviewed by a separate Sonnet reviewer: REQUEST_CHANGES, see Round 4)

Applies the 2026-11-30 decision on `yh3h0t` to the spec, Wave 1 types and unit contracts, and these contracts.

- all: every change to who can read mints a fresh dataKey AND indexKey; pre-bound invite and bind carry nextCommitment and send their grants in the same write; unbound invites mint nothing.
- #13: the fixture world now has epochs 0-3 with distinct keys; invite entries carry nextCommitment; grant sets follow membership periods; hostile envelopes moved to epochs 2 and 3. (#13 was not in the requested list but its chain would no longer verify.)
- #14: lookup hits open a 10-minute pre-invite chain read; ever-accepted chains are served to active and pending members; grants must be at the post-request epoch; standalone grants are self-only; only this invite's invitee may be a non-accepted recipient; joined test states renumbered.
- #16: pre-bound createInvite passthrough case; Hub rules stay Hub-side.
- #18: no raw keys in the public API; assertShareKeys and rotatedShareKeys removed; wrapShareGrants is self-only through rewrapShareGrant; NOT_FOUND invitee chain falls back to an unbound invite.
- #19: loads all ever-accepted chains; the keyring ignores grants for epochs outside the account's periods; per-epoch snapshot objectIds; composition-root rotation and self-rewrap duties.
- Late accept (new rule): when an epoch was minted after the invite, accept joins no epoch and sets stale until the owner rotates. ShareChainInvite.grantEpoch records this.
- Round 2 limit (a) is closed (spec section 1 records the 29-day cancel) and limit (b) is closed (the cancel needs no raw keys). Limits (c) and (d) and original UNRESOLVED (2) remain open. Original UNRESOLVED (1) and (3) are resolved.

### Open for review

1. Pre-invite chain read: a resource owner can read the sealed_chain of an account they looked up in the last 10 minutes, without notifying it. Needed to store a pre-bound invite and its grants atomically.
2. Pre-existing #19 race: minAcceptedEpoch is set to the epoch of a chain loaded after getOps, so a legitimate old-epoch op posted between the two can later be rejected EPOCH_REGRESSION and consumed. More frequent mints make it likelier. Not changed here. Fixed in Round 4 (B3).
3. Snapshots of a superseded epoch that a client had not read are rejected once its minAcceptedEpoch passes them; every membership change now does this. Fixed in Round 4 (B3): snapshots have no epoch floor.
4. A new device receives only the current epoch, so after frequent membership changes it sees little of its member's own history.
5. A failing or forked sealed_chain of a former member fails every load of the resource (fail closed). Round 4 (B4) fixes this for non-signers only. Chain-signer chains still fail closed; caching last-verified chains and a leave-then-revoke-device path are a follow-up.
6. Spec previously did not say how a non-minting demotion changes roleByEpoch; the contract now leaves the snapshot unchanged.

## Round 4 (review findings B1-B4, 2026-12-01; written by Claude Sonnet 5.5, re-reviewed and APPROVED by separate Claude Sonnet 5.5)

The separate Sonnet security and contract review of Round 3 returned REQUEST_CHANGES with four blocking findings and one hardening note.

- B1 (an old pending invite re-admits a removed member): spec section 3 rule 3; Share.types adds ShareChainInvite.createdAtSeq and ShareChainMember.lastRemovedSeq; chain-apply and chain-invites unit contracts reject accepted accounts, a second pending invite per account and pre-removal accept or bind, and carry revoke and leave replay cases; #14 syncs invite rows from the chain and adds removal-cancels-pending-invites and a duplicate-account case; #18 adds invite and bind guards, fake-reducer updates and replay cases. A bind to an account that another pending invite names is also rejected, so a pending pre-bound invite never names an accepted member (cancelling one would otherwise leave that member out of the new epoch).
- B2 (late accepter gets the superseded invite-epoch key): #14 getGrants filters by roleByEpoch and every mint deletes superseded pending grants (spec section 5, #29); new #14 state late-accept-no-superseded-grant; the threat model now says a malicious Hub can still leak that one grant.
- B3 (epoch boundary rejects valid ops and unread snapshots): #19 pin ShareClientResourcePin (the review calls it ShareClientPin) gains chainEpoch; the floor is max(old floor, chainEpoch read before getOps) after a drained page; snapshots pass no floor; new state read-ops-epoch-boundary-race. Spec section 4 rule 4, section 2 and residuals 5 and 11. The residual is wider than a never-seen snapshot: a colluding Hub and former editor can also sign a higher revision under an old-epoch objectId.
- B4 (one broken chain locks the resource): #19 fetches non-signer chains one at a time and omits those failing with CHAIN_INVALID, CHAIN_FORK, CHAIN_ROLLBACK, PEER_PIN_MISMATCH (the real code for the review's TOFU_MISMATCH) or NOT_FOUND, reporting them in unavailablePeers; new error code PEER_CHAIN_UNAVAILABLE (Share.types and the openShareEnvelope unit contract); a granted account that cannot be checked makes the state stale; new state load-tolerates-unavailable-non-signer in a new test file added to the #19 check. Skipped ops are consumed by the cursor.
- Hardening: rewrapShareGrant copies the target deviceId and kemPublic before its first await; the added test failed before the change and passes after it.

### Still open after Round 4

1. Chain-signer chains still fail closed. Every pre-bound accept, decline and leave makes that account a signer, so B4 protects only members who never signed (for example bound email invitees). Follow-up: cache last-verified chains, and leave-then-revoke-device.
2. With two or more accepted members whose chains cannot be verified, every mint still fails, including revoking one of them (#18 wraps for all other accepted members).
3. An op skipped with PEER_CHAIN_UNAVAILABLE is not re-read through the stored cursor if the chain comes back.
4. The real Hub modules (#25-#29, not yet contracted here) must replay shareChainApply before storing an entry, close the invite rows it cancels, delete superseded grants and filter retrieval by roleByEpoch (spec section 5).
5. An unlinked email-alias invite stays pending after a removal. It cannot re-admit or give a key, but leaves the removed person with pending-invitee chain access until the owner cancels it (spec residual 15). No module yet prompts the owner to cancel such dead invites.

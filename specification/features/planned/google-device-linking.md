---
status: planned
shippedIn: null
unitIds: []
owner: null
reviewedAt: null
---

# Automatic device trust after Google sign-in

Tracker item `0zrebk90nr`. Sign in with Google on a new Mac or iPhone. Harness
automatically requests approval from every eligible trusted device on the
account. Type the one-time code shown on the new device into the approval
prompt on a trusted device, then confirm with Face ID or Touch ID. The new
device starts syncing without a QR scanner or manual server settings. A trusted
device is an active, approval-capable device on the
signed [account device chain](sealed-account-sync.md).

Google sign-in establishes the Hub account that anchors device trust. For an
existing account, an enrolled device issues trust by signing the new chain
entry after code confirmation and Face ID or Touch ID. The Hub verifies the
signature against the account's enrolled devices and records the result.

## Request and approval

1. Before the browser handoff, the native app creates a random device ID and
   separate P-256 signing and HPKE recipient key pairs. Keep the private keys
   in Secure Enclave and the handles in device-only Keychain storage. Reuse them
   across a retried sign-in. The native app binds both public keys, the device ID,
   a random request ID and the enrollment purpose to its PKCE-protected Google
   handoff. The Google identity is the verified issuer and subject behind the
   Hub's actor ID. Email and device names are display metadata.
2. After the fresh handoff and proof of possession with the new signing key, the
   identity authority issues a short-lived, purpose-specific signed assertion.
   It binds the Google identity, audience, request ID, device ID and both exact
   public keys and the registered account chain anchor. The approver checks it
   against a pinned issuer key and its locally trusted anchor. The signer
   takes its inputs from the completed handoff and device proof. The enrollment
   relay and sync store have no access to the signing key or handoff capability,
   and a sync bearer session cannot mint assertions. Review this separation
   before selecting the issuer deployment. If it cannot be enforced, retain
   existing enrollment until an independent binding is available.
3. The broker queues the immutable request under the verified account for up to
   ten minutes. It sends generic notifications to eligible devices and retains
   the request for inbox polling or reconnect. After the Google handoff and
   device proof, the identity authority issues a uniformly random six-digit
   code for this request. It returns the code only to the requesting device over
   HTTPS and binds the verifier to the request digest and both new public keys.
   Keep the verifier and an atomic attempt counter at the identity authority.
   The code expires with the request. The new app shows the code and where to
   enter it. The trusted device shows one prompt with the account, request time,
   platform, requester-supplied device name and an empty code field. Keep the
   code out of the approver's review response, URLs, notifications, logs, the
   relay and captured live evidence.
4. The approver verifies the assertion, request expiry, key encodings and current
   signed chain head before accepting code input. The identity authority checks
   the typed code over HTTPS from the authenticated approver and limits the
   request to five wrong attempts across devices. A wrong code yields no grant.
   Exhaustion or expiry requires a fresh request and code. A correctly entered
   code yields a short-lived signed confirmation for the request digest and
   approving device. The native app then asks for biometric confirmation and
   checks that the same request and chain head still apply afterward.
   Reuse the existing Vault broker inbox, native biometric gate and signed
   decision flow (`yedhbr`). Give enrollment its own signed purpose and bind the
   decision to the request digest, account, new keys, current chain head and
   code confirmation, authorized scope and epoch list. A credential-release approval cannot
   enroll a device. Cancelled biometrics leave the request pending.
5. The approver signs the enrollment entry and wraps the permitted scope
   keys with the existing HPKE sync grant format. The signed decision commits
   to the new chain entry and the exact ciphertext bundle. Atomically compare
   the expected chain head, commit the enrollment and grants, and consume the
   request. Reject approvals without a matching, unexpired code confirmation.
   A committed request cannot authorize another enrollment. The first valid terminal decision wins. A stale head requires
   fresh review and approval. A lost response can fetch or idempotently retry
   the committed response by request ID. A denial or expiry releases no grants.
   Existing independent chain and grant writes are insufficient for enrollment.
6. The new app fetches the result with proof of possession, verifies the exact
   local request, validates the signed decision and chain back to its trusted
   account anchor, and opens the HPKE grants in the native process. It validates
   current scope and epoch commitments before persisting keys or enabling sync.
   Pin the verified head and surface success only after an encrypted record is
   fetched and read. The broker sees metadata, public keys and ciphertext.

The identity authority is trusted to bind the account to the device from its
Google handoff. Relay or storage compromise can still suppress or delay requests.
A fresh grant requires a biometric decision by an authorized device. A known
client rejects chain rollback against its pinned head. A new device validates the
account anchor and the head bound to its approval. A later concurrent revocation
can still be withheld from an isolated client until it learns a newer head.

## Vault migration, revocation and recovery

- Reuse existing Vault broker grants, connection pins and local biometric checks
  as inputs to the migration. Bind each replacement broker connection or role to
  the correct account, broker and device keys in the approved transcript. Grant
  only the approved scope keys. Preserve the existing per-action policy for
  passwords and OTPs and keep device signing and agreement keys local.
- A trusted admin revokes a device with a signed chain entry. Block new requests,
  grants, sync writes and live connections for that identity. Freeze writes on
  affected scopes until new epochs with fresh data keys and grants for remaining
  devices are committed. Previously downloaded plaintext stays readable by its
  holder. The existing stable index key permits correlation of opaque object IDs.
- Provision the account chain anchor through the existing verified Vault trust
  during migration. The first successful Google sign-in for a new account
  triggers its one-time bootstrap without a second approval prompt. Bind the
  genesis durably to the verified account and prepare a recovery package before
  the device can approve another device. An empty response from the sync relay
  cannot authorize a second genesis.
- If all trusted devices are lost, use the separately kept recovery secret and
  encrypted recovery device from sealed sync, together with a recovery copy of
  the pinned account anchor. Recover from an offline copy if the Vault is also
  unavailable. Verify the chain and grants, enroll a fresh device, and revoke
  lost devices and rotate affected epochs. If the recovery material is lost,
  existing encrypted history cannot be recovered through Google. Any destructive
  account reset requires separate approval.
- Retire the Vault `PairingView` sheet, its “Pair a computer” action and its QR
  scanner when Mac and iPhone can enroll and use Vault through the new path.
  Preserve verified legacy pins while deployed versions migrate. Review remote
  browser-viewer pairing separately because it grants remote-control access.
  Google login and the existing host-access policy remain separate from sealed
  key grants. Apply the same grant protocol to web and CLI in later slices.
  A headless OAuth sign-in code authenticates Google and grants no device trust.

## Implementation and proof

1. Review this protocol with Chief of Staff, including the issuer boundary,
   migration anchor and recovery path. Then add focused red/green PRs for
   enrollment authentication and atomicity, native approvals and sync activation,
   then Vault migration and the pairing UI removal.
2. Extend the existing Hub sync route tests, Vault broker tests, native Vault
   inbox fixture and Swift sealed interop checks. Cover same-account success,
   cross-account denial, substituted keys, wrong purpose, wrong code, bounded
   concurrent retries, expiry, biometric cancel,
   concurrency, lost replies, revocation races, stale or forged chains, recovery,
   and zero plaintext in transport and storage. Verify both native entry points
   and that the old Vault QR action and scan route are unreachable in Release.
3. A real native build, install and two-device approval is estimated at 15–30
   minutes and zero incremental provider fees per run. Extend the native Vault
   fixture and local Hub harness through their existing provider interfaces.
   Use one test-build-only `--device-trust-fixture` switch for deterministic
   identity, notifications, clock, and biometric fixtures. Use real crypto on
   synthetic keys. Show MOCK in the UI and logs. Test that Release rejects the
   switch and that fixtures open no real provider connections. The team updating
   the Hub or Vault protocol refreshes fixtures and both-language vectors in the
   same PR. Use fixture mode for tests, screenshots and mock video.
4. After release approval, run one physical-device check with no provider spend.
   Sign in on a clean new Mac with the authorized live Google account, confirm
   the request appears
   on trusted devices, enter the code on a trusted iPhone, confirm with Face ID,
   and read a
   synthetic synced item on the Mac. Record installed versions, test revision and
   the real sequence in the feature-delivery video without recording account
   credentials, the approval code, recovery material or key bytes.

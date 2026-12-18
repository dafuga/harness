# Protected Chrome recovery drill

Use a disposable ARM64 Linux engine. The phone, peer identity and website
are synthetic. Chrome, the keeper, broker socket and encrypted volume are real.
The drill creates empty volumes on one engine. It does not enroll another
computer or transfer a production session.

## Run offline acceptance

Use a checkout with locked dependencies, Node, Python 3 with cryptography,
Docker BuildKit and a dedicated test socket. Set TEST_SOCKET to the absolute
path of that socket. Keep production sockets and all account data out of this
environment. The image build downloads pinned packages. The test browser
has networking disabled except for its own loopback.

```sh
: "${TEST_SOCKET:?dedicated test engine required}"
test -S "$TEST_SOCKET" || exit 1
DOCKER_BUILDKIT=1 docker --host "unix://$TEST_SOCKET" build \
  --target protected-chrome -t harness-protected-chrome:test deploy/container-browser
bun x vitest run test/services/execution-runtimes/private-browser-*.test.ts \
  test/adapters/execution-runtimes/container-browser.test.ts
TMPDIR=/tmp HARNESS_TEST_PROTECTED_CHROME_SOCKET="$TEST_SOCKET" \
  bun x vitest run test/container-browser.e2e.test.ts -t 'stock Chrome'
```

Require a passing stock Chrome case. A skipped case gives no evidence.
The case saves a disposable site session, checks the volume contains only
profile.enc, copies it into empty storage, then tries a locked read, a wrong
key and denial. A fresh approval permits the agent to check the site.
A crash discards an unsaved marker. Expiring the site session, saving and
restoring again must leave the site signed out. Check the engine for leftover
test containers and volumes after the run. Never remove another job's resources.

## Installed acceptance

Follow [managed browser cutover](private-entry-cutover.md) for separate host
accounts, pinning, device enrollment, private viewer pairing and rollback.
Keep the original locked snapshot until the destination passes. Keep only
one writer. The phone uses the broker connection, device ID and executor
name to select the wrapped key. A different pairing can produce a different
key. Stop on a mismatch and preserve the original. Never reset enrollment
or export a key to try to recover a profile.

1. From the installed agent socket, check GET /status reports locked and
   POST /read returns 409. POST /open and deny on the phone. Verify locked.
2. Request open again. Check the profile and executor in Vault and approve
   with Face ID. Check a reviewed read on a harmless test site.
3. Request POST /private-entry. On the paired phone, verify view and control
   with a harmless action. Confirm agent reads return 409 throughout takeover.
   Tap Done and verify the reviewed result before the agent resumes.
4. POST /close and require saved true, locked status and no running browser.
   On failure keep the last good snapshot and stop. Repeat on the destination
   with a fresh approval. Check the site state and repeat after a change.
5. Record only redacted status and synthetic public pages. Never record the
   private viewer, biometric prompts, codes, account data or archive bytes.

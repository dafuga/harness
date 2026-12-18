# Duet Tracker runbook

Use one fresh, disposable Linux x86-64 Duet computer per approval. The cloud computer
can read the Tracker journal and publish node-scoped operations. Treat its task notes
and alerts as shared with the fleet. Keep credentials, private data and screenshots
out of the journal. Never enable host effects, jobs or automatic launches.

## Release gates

1. Obtain approval for the Pages and Worker revisions, the isolated grant database,
   the protected provisioning step and the production cutover. Follow
   [the single-hub cutover](tracker-cloudflare-hub-cutover.md). Keep the existing
   authority until the approved handoff. Test Workers use synthetic data only.
2. Apply only `packages/hub/db/migrations/0011-cloud-grants.sql` to a dedicated D1
   database. Bind that database as `CLOUD_GRANTS` on both Pages and Tracker Worker.
   Keep the application database separate. Use primary reads for revocation.
3. Through reviewed private provisioning, give both the same dedicated random
   `CLOUD_GRANT_SEED` (at least 32 random bytes encoded as text). On Pages pin
   the trusted primary broker's device signing point as `HARNESS_CLOUD_DEVICE_KEY`
   and its distinct biometric decision point as `HARNESS_CLOUD_PHONE_KEY`.
   Both use uncompressed P-256 X9.63 with unpadded base64url encoding. Supply the
   dedicated Access service credential as `CLOUD_ACCESS_JSON` on Pages when
   Access is enabled. Never reuse a Mac credential. Do not configure shared
   fallback sync keys or a static cloud node key for production.
4. Confirm the phone build uses those pins and the same Pages host. Confirm
   Chief delivery has one owner and an authenticated receiving channel.
   Verify both bindings before admitting a real request. Rate-limit the public
   request endpoint at the edge. No request bodies in logs.

## Isolated TEST rehearsal

Use the signed TEST phone build with the isolated Worker selected. Use the same
bootstrap steps below, replacing the final command with
`bun scripts/cloud-auth.ts --test -- sh`. The only TEST service host is
`harness-tracker-hub-duet-test.danielfugere28.workers.dev`. It replaces both
Pages and Tracker in the probe list. Source and package hosts stay the same.
Only synthetic tasks belong here. Confirm trusted phone enrollment and the two
public pins before starting the five-minute request. A successful TEST does
not authorize or prove the production cutover.

## Fresh computer

Allow outbound HTTPS to exactly these hosts for this procedure.

| Host                     | Use                                             |
| ------------------------ | ----------------------------------------------- |
| github.com               | Public Git checkout                             |
| registry.npmjs.org       | Pinned Bun archive and locked packages          |
| dafuga-harness.pages.dev | Enrollment requests and sealed redemption       |
| tracker-sync.novaylo.com | Native Tracker sync with service authentication |

Run inside Duet. Record only status codes. A redirect or 403 proves network
reachability alone. A 530 means the upstream route needs repair. Never follow
an Access redirect or copy a login session.

```sh
for host in github.com registry.npmjs.org dafuga-harness.pages.dev tracker-sync.novaylo.com
do
  curl -sS --max-time 8 -o /dev/null -w "$host %{http_code}\n" "https://$host/"
done
```

Use the following install steps in harness-cloud-setup. Start with no prior Tracker
state. Supply the reviewed full commit as HARNESS_REVISION. Stop on any mismatch.

```sh
set -eu
umask 077
test "$(uname -sm)" = 'Linux x86_64'
: "${HARNESS_REVISION:?reviewed revision required}"
export PATH="$HOME/.local/bin:$PATH"
mkdir -p "$HOME/.local/bin"
git clone --no-checkout https://github.com/dafuga/harness.git
cd harness
git checkout --detach "$HARNESS_REVISION"
test "$(git rev-parse HEAD)" = "$HARNESS_REVISION"
if ! command -v bun >/dev/null; then
  temp=$(mktemp -d)
  curl -fsS https://registry.npmjs.org/@oven/bun-linux-x64/-/bun-linux-x64-1.2.18.tgz -o "$temp/bun.tgz"
  test "$(openssl dgst -sha512 -binary "$temp/bun.tgz" | openssl base64 -A)" = 'okHdy9+Yov5BvI19FynnvsmQUP477SNJRv33TIHxs9cpj/ClgaYXMihS+yH0LCzYDFIeojfABiIHdBVUFmxqtQ=='
  tar -xzf "$temp/bun.tgz" -C "$temp" package/bin/bun
  install -m 755 "$temp/package/bin/bun" "$HOME/.local/bin/bun"
fi
sh scripts/cloud-bootstrap.sh
tracker help
bun scripts/cloud-auth.ts -- sh
```

Compare the six digits with the pending computer in the phone app. Approve only
a match using Face ID. The five-minute request can be redeemed once. The
temporary shell inherits the private spoke configuration. Keep it open for the
session. A different terminal will not inherit it. Only one grant can be active.
Revoke an earlier grant before replacing the computer.

## Live acceptance

Have Chief of Staff create a harmless proof task on another spoke and provide its
ID. In the enrolled shell run `tracker status` and wait for connected sync. Run
`tracker show "$ITEM"` and verify the remote title before calling
`tracker alert "$ITEM" "Duet proof. Please reply with the task title."`.
The alert becomes a shared Hub message on this item. Chief of Staff uses
`tracker reply "$MESSAGE_ID" "$TITLE"` on the receiving computer.
Repeat `tracker show "$ITEM" --notes-page 1` on Duet and follow later pages until
the matching reply arrives. A local receipt alone proves no delivery.

Record UTC times, commit, fresh environment, network results, CLI version,
iPhone build, approval outcome, connected state, task ID, message ID and matching
reply receipt on the private task. Do not record the comparison digits, private
files or payloads. Revoke on the phone and verify a subsequent sync fails.
Exit the shell and discard the computer. Revocation blocks new requests and
long-poll replies. It cannot erase journal data already received. The Access
credential has its own lifecycle and must be revoked separately if compromised.

## Recovery

Deny unexpected requests. After timeout or interrupted redemption, revoke any
active lease, discard the computer and start over. For rollback, revoke the lease,
disable enrollment and remove its Access authorization before restoring the prior
Worker and Pages revisions. Preserve the grant database for audit. Never repoint
DNS or restart a former authority outside the coordinated rollback.

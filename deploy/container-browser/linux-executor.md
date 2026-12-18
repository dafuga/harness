# Protected Chrome in a dedicated Linux guest

This stages a new ARM64 Ubuntu Colima guest. The guest operator, Docker
administrators and the Mac account controlling Colima are trusted. Docker
access is equivalent to guest root. Run agent work only as the restricted
Linux agent, never as the VM owner. A host process with access to Colima
can bypass the Linux account boundary. Do not switch existing workloads.

## Prepare a fresh guest

Confirm the profile name is unused, the existing Lima identity is present
and the Docker context is recorded. Use a FileVault-encrypted Mac.

```sh
colima start --profile harness-protected --cpu 2 --memory 4 --disk 16 \
  --mount none --ssh-config=false --ssh-agent=false --activate=false \
  --port-forwarder none --template=false
guest() { (cd / && colima ssh -p harness-protected -- "$@"); }
guest findmnt -t virtiofs
```

Reject host home mounts, any writable host mount or a changed Docker
context. Use df -P and diskutil info -plist on the actual backing devices
for both disk and datadisk under ~/.colima/\_lima. Require FileVault and
EncryptionThisVolumeProper on both. Repeat after a move. The browser
keeper separately encrypts the archive and uses tmpfs for decrypted state.
Do not mount the agent home, expose VNC, or publish Docker or DevTools.

From the reviewed checkout with locked dependencies, build the browser
and two Node bundles. Compare the image ID with the reviewed build output.
Keep the exact ID for installation.

```sh
git archive HEAD:deploy/container-browser | guest docker build \
  --target protected-chrome -t harness-protected-chrome:local -
guest docker image inspect --format '{{.Id}}' harness-protected-chrome:local
out=$(mktemp -d)
bun x esbuild deploy/container-browser/linux-{browser,driver}.mjs \
  --bundle --format=esm --platform=node --out-extension:.js=.mjs --outdir="$out" \
  --banner:js='import {createRequire as nodeRequire} from "node:module"; const require=nodeRequire(import.meta.url);'
tar cf - -C "$out" linux-browser.mjs linux-driver.mjs \
  -C "$PWD/deploy/container-browser" linux-dispose.py linux-browser.service install-linux.sh linux-user.conf \
  -C "$PWD/deploy/vault" peercred.c seccomp.json |
  guest sudo -n bash -ec 'mkdir -m 700 /root/browser-stage; tar xf - --no-same-owner -C /root/browser-stage'
```

The following administration runs **inside the guest**. Require gcc,
libc6-dev, curl, OpenSSL, Python 3, Docker and systemd. Verify all three
harness-browser identities are unused before creating them. Inspect the
dry run. Only the executor may join Docker among the two new users.

```sh
cd /root/browser-stage
systemd-sysusers --dry-run ./linux-user.conf
systemd-sysusers ./linux-user.conf
PLAN_ONLY=yes bash install-linux.sh "${IMAGE_ID:?reviewed image ID required}"
bash install-linux.sh "$IMAGE_ID"
```

The installer verifies the Node archive digest, builds the peer binding,
copies noVNC from the image and checks the empty volume as the browser
user. It refuses existing state. It leaves the unit disabled. On a partial
install stop and inspect the guest. Never delete an existing volume to retry.

Back in the checkout run the locked admission check in disposable mount
and network namespaces. It hides the Docker socket and uses a temporary
signer, synthetic configuration and no external route.

```sh
guest sudo -n unshare -mn bash -s < test/support/protectedChromeLinux.sh
```

## Activation requires a separate operator handoff

Keep the service off until all prerequisites pass. Use the approved
executor-key procedure in [private entry](private-entry-cutover.md) as
harness-browser-executor with state /var/lib/harness-browser. Verify the
public pin independently in the signed iPhone product. Never substitute a
fixture pin. Provision /etc/harness-browser/operator.json as root with
group harness-browser-executor and mode 0640. Supply the approved Google
subject or the literal `pin-on-first-sign-in`, viewer host, Access team,
audience, email and Tracker item using
the field names subject, host, team, audience, email and item. No credentials
or identifiers belong in source. Provide the reviewed Tracker flag command
at /usr/local/bin/tracker with only the required authority.

The phone listener on guest loopback 18441 requires the approved
pb-mac.novaylo.com HTTPS route. The viewer on guest loopback 18442
requires a separate Access application with WebSocket support. Preserve
Host, Origin and the signed Access assertion. Do not route the agent socket.
Verify the ingress owner and rollback before enabling either route.

Start harness-browser.service under operator supervision. Require locked
status on /var/lib/harness-browser-api/agent.sock as harness-browser-agent.
Enroll the phone, pair the viewer and run the [acceptance drill](protected-profile-proof.md).
The agent read exposes only a Google session classification. Viewer Done
revokes the stream and closes private windows before checking Google.
A failed check holds agent reads. A new pairing can select a different
profile key. Never assume an archive alone grants portability.

For rollback, finish private entry, close and require saved true, disable
ingress, then stop and disable the service. Verify the container is gone.
Retain the encrypted volume, enrollment and previous signed app. Stop the
VM only after checking for other workloads. Never reset a phone binding
or replace a key to resolve an unlock failure.

# Receive a sealed Chrome archive

Use this receiver only with an approved, already encrypted keeper backup.
It has no browser or source-account access. It cannot migrate a macOS
Chrome directory. Keep the source locked and retain the last good copy.
Before transfer confirm the same broker connection, phone binding and
executor name will be available at the destination. A new connection
may select a different key. Verify the SHA-256 digest independently with
the backup owner. A matching digest checks transport integrity only.
Authentication happens in the keeper after fresh approval.

Prepare the dedicated guest using the Linux executor runbook. Stop the
broker and check the empty destination. Use a reviewed image ID and
the approved backup transport as the standard input to this command.
Run inside the guest as the operator. Never pass archive bytes in arguments.

```sh
set -euo pipefail
test "$(systemctl is-active harness-browser.service || true)" = inactive
image=$(cat /opt/harness-browser/image)
volume=harness-browser-google-slack-profile
test "$(docker volume inspect --format '{{.Driver}} {{index .Labels "org.harness.protected"}}' "$volume")" = 'local google-slack'
active=$(docker ps -aq --filter "volume=$volume")
test -z "$active"
docker run --rm -i --pull=never --network none --read-only \
  --cap-drop ALL --security-opt=no-new-privileges --memory 128m --pids-limit 32 \
  --mount "type=volume,source=$volume,target=/profile" \
  --entrypoint python3 "$image" -I -c "$(cat sealed-restore.py)" "${EXPECTED_SHA256:?}"
```

Require success from both transport and receiver. A crash can leave a
partial file. A failed sync may leave a complete file. Stop for operator
review on any failure. The receiver never replaces existing data. Do not
clear the directory to retry. Keep one writer throughout cutover.

Run [installed acceptance](protected-profile-proof.md) before retiring the
source. If authentication fails, stop the destination, isolate it and
return to the original locked snapshot under operator control. Never reset
phone enrollment to try to read an archive.

Run `python3 test/support/test_sealed_restore.py` with cryptography installed
for synthetic round-trip, rejection and sibling-preservation tests.

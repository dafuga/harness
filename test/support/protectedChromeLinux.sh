#!/usr/bin/env bash
# Guest-only admission smoke. No home mounts, outbound network, real keys or Docker access.
set -euo pipefail
[[ "$EUID" == 0 && $(uname -s) == Linux ]]
[[ $(readlink /proc/self/ns/mnt) != "$(readlink /proc/1/ns/mnt)" ]]
[[ $(readlink /proc/self/ns/net) != "$(readlink /proc/1/ns/net)" ]]
mount --make-rprivate /
ip link set lo up
executor=harness-browser-executor
agent=harness-browser-agent
state=/var/lib/harness-browser
api=$state-api
socket=$api/agent.sock
root=/opt/harness-browser
if runuser -u "$agent" -- test -w /run/docker.sock; then exit 1; fi
if runuser -u "$agent" -- test -r "$state"; then exit 1; fi
if runuser -u "$agent" -- test -w "$api"; then exit 1; fi
mount --bind /dev/null /run/docker.sock
for path in "$state" "$api" /usr/local/bin /etc/harness-browser; do
    mount -t tmpfs tmpfs "$path"
done
chown "$executor" "$state"
chmod 700 "$state"
chown "$executor:harness-browser-api" "$api"
chmod 2710 "$api"
ln -s /usr/bin/false /usr/local/bin/tracker
printf '{"subject":"123456789012345","team":"example","audience":"%064d","email":"a@example.invalid","item":"abcdef","host":"viewer.example.invalid"}\n' 0 > /etc/harness-browser/operator.json
chgrp "$executor" /etc/harness-browser/operator.json
chmod 640 /etc/harness-browser/operator.json
umask 077
runuser -u "$executor" -- openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$state/executor-key.pem"
cd "$root"
setpriv --reuid="$executor" --regid=harness-browser-api --init-groups --no-new-privs \
    env -i PATH=/usr/bin:/bin HOME="$state" ./node linux-browser.mjs &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
for _ in {1..100}; do
    [[ ! -S "$socket" ]] || break
    sleep 0.05
done
agent_request() {
    runuser -u "$agent" -- curl -sS --unix-socket "$socket" "$@"
}
agent_request http://localhost/status | grep -q '"phase":"locked"'
[[ $(curl --unix-socket "$socket" -sS -o /dev/null -w '%{http_code}' http://localhost/status) == 403 ]]
for route in read private-entry open; do
    [[ $(agent_request -sS -X POST -o /dev/null -w '%{http_code}' "http://localhost/$route") == 409 ]]
done
[[ $(curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:18442/) == 403 ]]
curl -sS -o /dev/null http://127.0.0.1:18441/
kill -TERM "$pid"
wait "$pid"
trap - EXIT
[[ ! -S "$socket" ]]
echo 'MOCK operator. Agent locked. Foreign UID, unenrolled phone and unpaired viewer refused. Shutdown drained.'

#!/usr/bin/env bash
# First install in a dedicated ARM64 guest. Never adopt existing state or start listeners.
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin
unset DOCKER_CONTEXT DOCKER_HOST
[[ $(uname -sm) == 'Linux aarch64' && $EUID == 0 && $# == 1 ]]
[[ $1 =~ ^sha256:[0-9a-f]{64}$ ]]
cd "$(dirname "$0")"
root=/opt/harness-browser
state=/var/lib/harness-browser
unit=/etc/systemd/system/harness-browser.service
volume=harness-browser-google-slack-profile
executor=harness-browser-executor
agent=harness-browser-agent
api=harness-browser-api
for path in "$root" "$state" "$state-api" /etc/harness-browser /var/lib/harness-agent "$unit"; do
    [[ ! -e $path && ! -L $path ]] || { echo 'Existing installation. Stop.' >&2; exit 1; }
done
[[ $(docker image inspect --format '{{.Id}} {{.Config.User}}' "$1") == "$1 10001:10001" ]]
volumes=$(docker volume ls -q --filter "name=^$volume$")
[[ -z $volumes ]]
containers=$(docker ps -aq --filter 'name=^/harness-browser-google-slack$')
[[ -z $containers ]]
for user in "$agent" "$executor"; do
    [[ $(id -u "$user") != 0 && $(getent passwd "$user"|cut -d: -f7) == /usr/sbin/nologin ]]
done
[[ $(id -u "$agent") != "$(id -u "$executor")" ]]
[[ $(id -Gn "$agent") == "$agent $api" ]]
[[ $(id -gn "$executor") == "$executor" ]]
[[ $(id -Gn "$executor") =~ (^|[[:space:]])docker($|[[:space:]]) ]]
if [[ ${PLAN_ONLY:-} == yes ]]; then
    echo 'Fresh guest. Create service, private directories and empty profile volume. No deletes.'
    exit 0
fi

scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
archive=node-v24.24.0-linux-arm64.tar.gz
curl -fsSL --limit-rate 5M "https://nodejs.org/dist/v24.24.0/$archive" -o "$scratch/node.tgz"
echo "b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8  $scratch/node.tgz" | sha256sum -c -
tar xzf "$scratch/node.tgz" -C "$scratch" --strip-components=1
cc -shared -fPIC -I "$scratch/include/node" -Wall -Wextra -Werror -o "$scratch/peer.node" peercred.c
"$scratch/bin/node" --check linux-browser.mjs
"$scratch/bin/node" --check linux-driver.mjs

mkdir -m 755 "$root"
install -m 755 "$scratch/bin/node" "$root/node"
install -m 644 "$scratch/peer.node" linux-{browser,driver}.mjs linux-dispose.py seccomp.json "$root/"
echo "$1" > "$root/image"
echo '{"devices":[]}' > "$root/trust.json"
chmod 644 "$root/image" "$root/trust.json"
mkdir -m 755 "$root/viewer"
docker run --rm --network none --read-only --cap-drop ALL --security-opt=no-new-privileges \
    --entrypoint tar "$1" -chf - -C /usr/share/novnc . |
    tar xf - --no-same-owner --no-same-permissions -C "$root/viewer"
version=$(docker run --rm --network none --read-only --entrypoint dpkg-query "$1" -W '-f=${Version}' novnc)
printf '{"version":"%s"}\n' "$version" > "$root/viewer/package.json"
chmod -R a+rX "$root/viewer"
install -d -o "$executor" -g "$executor" -m 700 "$state"
install -d -o "$agent" -g "$agent" -m 700 /var/lib/harness-agent
install -d -o "$executor" -g "$api" -m 2710 "$state-api"
install -d -o root -g "$executor" -m 750 /etc/harness-browser
docker volume create --label org.harness.protected=google-slack "$volume" >/dev/null
docker run --rm --network none --read-only --cap-drop ALL --security-opt=no-new-privileges \
    --mount "type=volume,source=$volume,target=/profile" --entrypoint sh "$1" \
    -ec 'test -w /profile && test -z "$(ls -A /profile)"'
install -m 644 linux-browser.service "$unit"
systemd-analyze verify "$unit"
systemctl daemon-reload

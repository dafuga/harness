#!/usr/bin/env bash
# The X adapter's Chromium on a virtual display. VNC and DevTools listen on container loopback only.
# The protected profile has its own start script, protected-entrypoint.sh.
set -euo pipefail

export HOME=/profile XDG_CONFIG_HOME=/profile/.config XDG_CACHE_HOME=/tmp/cache DISPLAY=:99
size=${BROWSER_SCREEN:-600x1100}
[[ "$size" =~ ^[0-9]{3,4}x[0-9]{3,4}$ ]] || { echo 'BROWSER_SCREEN must be WIDTHxHEIGHT.' >&2; exit 1; }

[[ "${1-chromium}" == chromium && "$#" -le 1 ]] || { echo 'Unrecognized browser mode.' >&2; exit 1; }
profile=/profile/chromium

# A recreated container has a new hostname, so a lock left in the saved profile is stale.
rm -f "$profile"/Singleton{Lock,Cookie,Socket}

# Authentication happens at the host gate; VNC itself is reachable only from inside this container.
Xvnc :99 -geometry "$size" -depth 24 -localhost -rfbport 5900 -SecurityTypes None \
  -AlwaysShared -nolisten tcp >/dev/null 2>&1 &
display=$!
for _ in $(seq 1 100); do
  [ -S /tmp/.X11-unix/X99 ] && break
  sleep 0.1
done
[ -S /tmp/.X11-unix/X99 ] || { echo 'The virtual display did not start.' >&2; exit 1; }
# A window that opens while the window manager is still starting can stay hidden for good.
rm -f /tmp/windows-ready
openbox --startup 'touch /tmp/windows-ready' >/dev/null 2>&1 &
for _ in $(seq 1 100); do
  [ -e /tmp/windows-ready ] && break
  sleep 0.1
done
[ -e /tmp/windows-ready ] || { echo 'The window manager did not start.' >&2; exit 1; }

chromium --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 --password-store=basic \
  --user-data-dir="$profile" --no-first-run --no-default-browser-check \
  --disable-gpu --disable-sync --hide-crash-restore-bubble \
  --window-position=0,0 --window-size="${size/x/,}" --start-maximized about:blank >/dev/null 2>&1 &
browser=$!

stop() {
  kill -TERM "$browser" 2>/dev/null || true
  wait "$browser" 2>/dev/null || true
  kill "$display" 2>/dev/null || true
  exit 0
}
trap stop TERM INT
# Either one exiting ends the container, and Docker's restart policy brings both back.
wait -n "$browser" "$display"
exit 1

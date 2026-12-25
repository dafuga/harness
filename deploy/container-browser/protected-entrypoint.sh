#!/usr/bin/env bash
# One encrypted profile and one open browser: full Chrome on a virtual display, or the light browser with no display.
# TERM closes the browser and saves. USR1 closes it, saves, and opens the page in the other browser.
set -euo pipefail
ulimit -c 0

work=/tmp/protected
profile=$work/home/google-chrome
export HOME=$work/home XDG_CONFIG_HOME=$work/home/.config XDG_CACHE_HOME=/tmp/cache DISPLAY=:99
export PROFILE_BROWSER=${PROFILE_BROWSER:-light}
size=${BROWSER_SCREEN:-600x1100}
[[ "$size" =~ ^[0-9]{3,4}x[0-9]{3,4}$ ]] || { echo 'BROWSER_SCREEN must be WIDTHxHEIGHT.' >&2; exit 1; }
[[ "$PROFILE_BROWSER" =~ ^(full|light)$ ]] || { echo 'Unrecognized browser.' >&2; exit 1; }
kind=$PROFILE_BROWSER
common=(--user-data-dir="$profile" --no-first-run --no-default-browser-check --disable-gpu --disable-sync)
browser='' display='' bus='' view='' stop='' swap=''

wait_for() {
  for _ in $(seq 1 200); do
    [[ -e "$1" ]] && return 0
    sleep 0.05
  done
  echo "$2 did not start." >&2
  exit 1
}

open_full() {
  if [[ -z "$display" ]]; then
    install -d -m 700 /tmp/harness-chrome-session
    rm -f /tmp/harness-chrome-session/{bus,windows-ready}
    dbus-daemon --session --address="$DBUS_SESSION_BUS_ADDRESS" --nofork >/dev/null 2>&1 &
    bus=$!
    wait_for /tmp/harness-chrome-session/bus 'The Chrome session bus'
    # Authentication happens at the host gate; VNC itself is reachable only from inside this container.
    Xvnc :99 -geometry "$size" -depth 24 -localhost -rfbport 5900 -SecurityTypes None \
      -AlwaysShared -nolisten tcp >/dev/null 2>&1 &
    display=$!
    wait_for /tmp/.X11-unix/X99 'The virtual display'
    # A window that opens while the window manager is still starting can stay hidden for good.
    openbox --startup 'touch /tmp/harness-chrome-session/windows-ready' >/dev/null 2>&1 &
    wait_for /tmp/harness-chrome-session/windows-ready 'The window manager'
  fi
  # Stock Chrome with nothing that lets a program control it.
  setsid /usr/bin/google-chrome-stable --force-renderer-accessibility "${common[@]}" --hide-crash-restore-bubble \
    --window-position=0,0 --window-size="${size/x/,}" --start-maximized "$1" >/dev/null 2>&1 &
  browser=$!
  # Shows the page from outside Chrome. It holds nothing, so it may start again at any time.
  setsid bash -c 'while true; do python3 -I "$@"; sleep 2; done' view \
    /opt/browser/full-browser-view.py $work/view.sock "$profile" >/dev/null 2>&1 &
  view=$!
}

open_light() {
  setsid python3 -I /opt/browser/light-browser.py $work/view.sock "$1" \
    /opt/light-browser/chrome-headless-shell "${common[@]}" >/dev/null 2>&1 &
  browser=$!
  wait_for $work/view.sock 'The light browser'
}

open_browser() {
  # Left in memory by the browser that closed, or by the keeper from the saved profile.
  local page=about:blank
  if [[ -f $work/last-page ]]; then
    page=$(<$work/last-page)
    rm -f $work/last-page
    [[ "$page" =~ ^https?:// ]] || page=about:blank
  fi
  install -d -m 700 "$profile"
  # A recreated container has a new hostname, so a lock left in the saved profile is stale.
  rm -f "$profile"/Singleton{Lock,Cookie,Socket}
  "open_$kind" "$page"
  # The executor reads this. It exists only while a browser is open.
  printf '%s' "$kind" >$work/open
}

group_gone() {
  for _ in $(seq 1 "$2"); do
    kill -0 -- "-$1" 2>/dev/null || return 0
    sleep 0.1
  done
  return 1
}

# The network service can still be writing the profile after the browser parent exits.
close_browser() {
  rm -f $work/open
  if [[ "$kind" == full ]]; then
    # The view leaves the address of the open page, which it reads from the screen's accessibility. It gets
    # 1.5 seconds, taken from the wait for Chrome: Docker ends everything 30 seconds after a stop.
    kill -TERM -- "-$view" 2>/dev/null || true
    group_gone "$view" 15 || kill -KILL -- "-$view" 2>/dev/null || true
    rm -f $work/view.sock
    local window
    for window in $(xprop -root _NET_CLIENT_LIST | grep -oE '0x[0-9a-f]+'); do
      if xprop -id "$window" _NET_WM_PID 2>/dev/null | grep -qE "= ${browser}$"; then
        wmctrl -ic "$window" >/dev/null 2>&1 || true
      fi
    done
    group_gone "$browser" 85 && return 0
    kill -TERM -- "-$browser" 2>/dev/null || true
  else
    # The driver closes its browser as a person would. A signal to the browser itself would not save.
    kill -TERM "$browser" 2>/dev/null || true
  fi
  # Never save the profile of an active process group.
  group_gone "$browser" 170 || exit 1
}

save() {
  close_browser
  printf 'save\n' >&"${VAULT[1]}"
  wait "$keeper"
  exit 0
}

# The keeper refuses a second time, and after a refusal the last good save stands.
switch() {
  close_browser
  local state=
  printf 'switch\n' >&"${VAULT[1]}"
  read -r -t 30 state <&"${VAULT[0]}" && [[ "$state" == switched ]] || exit 1
  if [[ "$kind" == full ]]; then
    # The light browser needs no display, so its memory is given back.
    kill "$display" "$bus" 2>/dev/null || true
    wait "$display" "$bus" 2>/dev/null || true
    display='' bus='' kind=light
  else
    kind=full
  fi
  open_browser
}

coproc VAULT { exec python3 -I /opt/browser/protected-profile.py; }
keeper=$VAULT_PID
read -r state <&"${VAULT[0]}" && [[ "$state" == ready ]] || exit 1
# Signals only leave a note, so a stop that arrives during a switch waits for it.
trap 'stop=1' TERM INT
trap 'swap=1' USR1
open_browser
while true; do
  [[ -z "$stop" ]] || save
  if [[ -n "$swap" ]]; then
    swap=''
    switch
    continue
  fi
  for part in "$browser" "$keeper" $display $bus; do
    kill -0 "$part" 2>/dev/null || exit 1
  done
  # Short naps, because a signal between the checks and the wait does not end the wait.
  sleep 0.5 & wait $! || true
done

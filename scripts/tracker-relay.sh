#!/bin/bash
# Reverse tunnel that gives a spoke its Tracker hub, run by the relay LaunchAgent.
# usage: tracker-relay.sh <ssh-host> <port> <state-dir>
#
# A dropped connection can leave the spoke's sshd listening on the port with nobody
# behind it, so every new tunnel is refused. Before binding, end that listener.
set -euo pipefail
host=$1 port=$2 state=$3
ssh_options=(-o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10
	-o ServerAliveInterval=15 -o ServerAliveCountMax=3)

# Starts of the last 5 minutes; `tracker health` alerts when there are too many.
starts=$state/$host.relay-starts
now=$(date +%s)
{
	awk -v since="$((now - 300))" '$1 > since' "$starts" 2>/dev/null || true
	echo "$now"
} >"$starts.tmp" && mv "$starts.tmp" "$starts"

# Without the hub here even a working listener cannot answer, so there is nothing to judge.
if curl -s -o /dev/null -m 10 "http://127.0.0.1:$port/"; then
	ssh "${ssh_options[@]}" "$host" sh -s -- "$port" <<'REMOTE' || echo "relay-preflight: could not check $host"
set -eu
port=$1
command -v curl >/dev/null || exit 0
alive() { curl -s -o /dev/null -m 10 "http://127.0.0.1:$port/"; }
pids=$(PATH=$PATH:/usr/sbin lsof -nP -t -iTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)
[ -n "$pids" ] || exit 0
if alive || alive; then
	echo "relay-preflight: port $port answers; leaving its listener"
	exit 0
fi
user=$(id -un)
echo "$pids" | while read -r pid; do
	# Only this user's forward-only session: no terminal, no @notty command.
	case "$(ps -o command= -p "$pid" | sed 's/ *$//')" in
	"sshd-session: $user" | "sshd: $user")
		kill "$pid"
		echo "relay-preflight: ended stale listener $pid on port $port"
		;;
	*) echo "relay-preflight: port $port is held by pid $pid, which is not a stale tunnel" ;;
	esac
done
sleep 1
REMOTE
fi

exec ssh -N "${ssh_options[@]}" -o ExitOnForwardFailure=yes \
	-R "127.0.0.1:$port:127.0.0.1:$port" "$host"

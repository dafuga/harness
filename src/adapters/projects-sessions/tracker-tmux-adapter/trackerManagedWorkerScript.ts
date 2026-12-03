// @harness-uid u_fyf7e7kyi5
export const workerScript = `#!/bin/sh
set -u
umask 077
run_dir=$1
token=$2
shift 2
remove_guest_auth() {
	if [ "\${HARNESS_TRACKER_GUEST_AUTH_FILE:-}" = "$run_dir/guest-auth.json" ]; then
		/bin/rm -f "$run_dir/guest-auth.json"
	fi
}
trap 'remove_guest_auth' 0
printf '%s\\n' "$token" > "$run_dir/started.tmp" || exit 125
/bin/mv "$run_dir/started.tmp" "$run_dir/started" || exit 125
began=$(/bin/date +%s)
"$@"
result=$?
remove_guest_auth
capture_pane() {
	"$HARNESS_TRACKER_TMUX" -L "$HARNESS_TRACKER_SOCKET" capture-pane -p -J -S -16 -t "=$HARNESS_TRACKER_PANE:" 2>/dev/null
}
if [ "$result" -ne 0 ] && [ -n "\${HARNESS_TRACKER_PANE:-}" ]; then
	if [ "\${HARNESS_TRACKER_GEMINI:-}" = 1 ]; then
		# Retain fixed diagnostics only. Provider error text can contain request data.
		capture_pane | /usr/bin/awk '
			{ line = tolower($0) }
			line ~ /^[[:space:]]*(error:|fatal:|✖|✕)/ {
				if (line ~ /resource_exhausted|http[[:space:]]+429|quota (reached|exhausted|exceeded)|exhausted your capacity/) {
					cause = "Error: Gemini baseline quota exhausted"
				} else {
					cause = "Error: Gemini reported a provider failure"
				}
			}
			END { if (cause != "") print cause }
		' > "$run_dir/startup-error"
	elif [ "$(($(/bin/date +%s) - began))" -le 60 ]; then
		# Other providers retain their existing startup-only diagnostic.
		capture_pane | /usr/bin/grep -iE '^[[:space:]]*(error|fatal):[[:space:]]' | /usr/bin/tail -n 1 |
			/usr/bin/head -c 500 > "$run_dir/startup-error"
	fi
fi
printf '%s\\n' "$result" > "$run_dir/exit.tmp"
/bin/mv "$run_dir/exit.tmp" "$run_dir/exit"
exit "$result"
`;

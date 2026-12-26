// @harness-uid u_i4mckl4nab
export const trackerManagedWorkerScript = `#!/bin/sh
set -u
umask 077
run_dir=$1
token=$2
key_stdin_file=\${HARNESS_TRACKER_KEY_STDIN_FILE:-}
muse_run=\${HARNESS_TRACKER_MUSE:-}
unset HARNESS_TRACKER_KEY_STDIN_FILE HARNESS_TRACKER_MUSE
shift 2
tmp_base=\${TMPDIR:-\${HOME:+$HOME/.cache/harness-tmp}}
run_tmp=
setup_run_tmp() {
	[ -n "$tmp_base" ] || return 0
	/bin/mkdir -p "$tmp_base/runs" "\${NODE_COMPILE_CACHE:-$tmp_base/node-compile-cache}" "\${PWTEST_CACHE_DIR:-$tmp_base/playwright-transform-cache}" 2>/dev/null || return 0
	run_tmp=$(mktemp -d "$tmp_base/runs/run-XXXXXX" 2>/dev/null) || run_tmp=
	if [ -n "$run_tmp" ]; then
		TMPDIR=$run_tmp
		TMP=$run_tmp
		TEMP=$run_tmp
		export TMPDIR TMP TEMP
	fi
}
remove_run_tmp() {
	if [ -n "\${run_tmp:-}" ] && [ -d "$run_tmp" ]; then
		/bin/rm -rf "$run_tmp" 2>/dev/null || true
	fi
}
remove_guest_auth() {
	if [ "\${HARNESS_TRACKER_GUEST_AUTH_FILE:-}" = "$run_dir/guest-auth.json" ]; then
		/bin/rm -f "$run_dir/guest-auth.json"
	fi
}
capture_pane() {
	"$HARNESS_TRACKER_TMUX" -L "$HARNESS_TRACKER_SOCKET" capture-pane -p -J -S -16 -t "=$HARNESS_TRACKER_PANE:" 2>/dev/null
}
record_pane_tail() {
	if [ -n "\${HARNESS_TRACKER_PANE:-}" ]; then
		capture_pane | /usr/bin/awk 'NF { lines[n++ % 6] = $0 } END { m = n < 6 ? n : 6; for (i = n - m; i < n; i++) print lines[i % 6] }' |
			/usr/bin/head -c 600 > "$run_dir/pane-tail.tmp" && /bin/mv "$run_dir/pane-tail.tmp" "$run_dir/pane-tail"
	fi
}
classify_muse_error() {
	/usr/bin/awk '
		{ line = tolower($0) }
		line ~ /http[[:space:]]+402|billing_error/ { billing = 1 }
		line ~ /http[[:space:]]+429|resource_exhausted|quota (exhausted|exceeded)/ { quota = 1 }
		END {
			if (billing) print "Error: Muse HTTP 402 billing_error"
			else if (quota) print "Error: Muse quota exhausted"
		}'
}
run_muse() (
	# Account login (~/.config/muse/auth.json) must never be overridden by META_API_KEY.
	unset META_API_KEY
	# Keep stdout on the pane and send stderr only to the status filter.
	exec 3>&1
	{
		if [ -n "$key_stdin_file" ]; then
			"$@" < "$key_stdin_file" 2>&1 1>&3 3>&-
		else
			"$@" </dev/null 2>&1 1>&3 3>&-
		fi
		printf '%s\\n' "$?" > "$run_dir/muse-exit"
	} | classify_muse_error > "$run_dir/startup-error"
	muse_result=$(/bin/cat "$run_dir/muse-exit") || exit 125
	/bin/rm -f "$run_dir/muse-exit"
	[ "$muse_result" -ne 0 ] || /bin/rm -f "$run_dir/startup-error"
	exit "$muse_result"
)
stop_worker_group() {
	trap '' TERM
	kill -TERM -$$ 2>/dev/null || true
}
finish_worker() {
	stop_worker_group
	remove_guest_auth
	remove_run_tmp
	"$HARNESS_EXECUTABLE" hygiene _finish
}
on_signal() {
	sig=$1
	trap - 0 HUP INT TERM
	finish_worker
	[ -n "$muse_run" ] || [ -n "$key_stdin_file" ] || record_pane_tail
	[ -e "$run_dir/exit" ] || { printf '%s\\n' "$sig" > "$run_dir/exit.tmp" && /bin/mv "$run_dir/exit.tmp" "$run_dir/exit"; }
	exit "$sig"
}
trap 'finish_worker' 0
for pair in 'HUP:129' 'INT:130' 'TERM:143'; do trap "on_signal \${pair#*:}" "\${pair%%:*}"; done
setup_run_tmp
printf '%s\\n' "$token" > "$run_dir/started.tmp" || exit 125
/bin/mv "$run_dir/started.tmp" "$run_dir/started" || exit 125
began=$(/bin/date +%s)
if "$HARNESS_EXECUTABLE" hygiene _start "$$" "$HARNESS_TRACKER_MAX_RUN_MINUTES"; then
	if [ -n "$muse_run" ] || [ -n "$key_stdin_file" ]; then
		run_muse "$@"
	else
		"$@"
	fi
	result=$?
else
	result=125
	printf '%s\\n' 'Computer hygiene supervisor did not start' > "$run_dir/startup-error"
fi
remove_guest_auth
if [ "$result" -ne 0 ] && [ -n "\${HARNESS_TRACKER_PANE:-}" ]; then
	if [ -n "$muse_run" ] || [ -n "$key_stdin_file" ]; then
		[ -s "$run_dir/startup-error" ] ||
			capture_pane | classify_muse_error > "$run_dir/startup-error"
		[ -s "$run_dir/startup-error" ] ||
			printf '%s\\n' 'Error: Muse exited unsuccessfully' > "$run_dir/startup-error"
	elif [ "\${HARNESS_TRACKER_GEMINI:-}" = 1 ]; then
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
	if [ -z "$muse_run" ] && [ -z "$key_stdin_file" ] && [ ! -s "$run_dir/startup-error" ]; then record_pane_tail; fi
fi
printf '%s\\n' "$result" > "$run_dir/exit.tmp"
/bin/mv "$run_dir/exit.tmp" "$run_dir/exit"
exit "$result"
`;

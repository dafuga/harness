#!/usr/bin/env bash
set -eu
slot_directory="/tmp/harness-h12bs4-quality-haiku-fix-checks-$(id -u)"
mkdir -pm 700 "$slot_directory"
while true; do
	for slot in {1..8}; do
		exec 9>"$slot_directory/$slot"
		if flock -n 9; then
			exec taskset -c 0-5 "$@"
		fi
		exec 9>&-
	done
	sleep 0.15
done

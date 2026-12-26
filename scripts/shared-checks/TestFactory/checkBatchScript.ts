/** Runs a folder of jobs; a failed file is reported by the reporter, so the script succeeds. */
export function jobScript(folder: string, workers: number) {
	return `export BATCH_ROOT="$PWD" REPORTER="$1"
# macOS has no timeout of its own.
export LIMIT="$(command -v timeout || command -v gtimeout)"
LIMIT="\${LIMIT:+$LIMIT 600}"
one() {
	cd "$BATCH_ROOT/$(head -1 "$1")" && tail -n +2 "$1" | xargs $LIMIT node "$BATCH_ROOT/node_modules/vitest/vitest.mjs" run --maxWorkers=${workers} --minWorkers=1 --no-cache --testTimeout=20000 --reporter="$REPORTER" >"$1.log" 2>&1
	# One whole line per write, so lines of runs side by side never mix.
	grep --line-buffered '^@@' "$1.log"
	# A listed file that reported nothing was cut off or did not load: not finished, never silence.
	tail -n +2 "$1" | while read -r file; do
		name="\${file#$BATCH_ROOT/}"
		grep -qF -e "\\"id\\":\\"$name > " -e "\\"id\\":\\"$name\\"" "$1.log" || printf '@@{"id":"%s","ok":false,"why":"not-finished"}\\n' "$name"
	done
}
export -f one
ls ${folder}/??? | xargs -I{} bash -c 'one {}'
true
`;
}

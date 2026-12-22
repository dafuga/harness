import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkGit } from '../checkGit';
import { unitJobs } from '../checkUnitJobs';
import { isLight, safetySet } from './checkUnitLight';

/**
 * Writes what a worker's lanes run to the given folder: the light test files and the picture units.
 * The safety set comes from the checkout this tool runs from, so it holds for older commits too.
 */
const root = process.cwd();
const out = process.argv[2]!;
const workers = Number(process.argv[3]) || 6;
const safety = new Set(safetySet(join(import.meta.dirname, '../../..')));
const files = checkGit(root, ['ls-files', '*.test.ts'])
	.split('\n')
	.filter((testFile) => !/(^output\/|\.e2e\.)/.test(testFile) && isLight({ testFile }, safety));
const pictures = unitJobs(root, undefined, true).filter((job) => job.shot);
/**
 * Small one-worker Vitest runs, six side by side, each in its own workspace with its own
 * configuration. One slow file then holds back only its own run.
 */
function writeJobs() {
	const groups = new Map<string, string[]>();
	for (const file of files) {
		const workspace = file.match(/^packages\/[^/]+/)?.[0] ?? '.';
		groups.set(workspace, [...(groups.get(workspace) ?? []), file]);
	}
	const jobs = join(out, 'jobs');
	rmSync(jobs, { recursive: true, force: true });
	mkdirSync(jobs);
	let count = 0;
	for (const [workspace, names] of groups) {
		const parts = Math.max(1, Math.round(names.length / 12));
		for (let part = 0; part < parts; part++) {
			const chosen = names.filter((_, at) => at % parts === part);
			const text = [workspace, ...chosen.map((name) => join(root, name))].join('\n') + '\n';
			writeFileSync(join(jobs, String(count++).padStart(3, '0')), text);
		}
	}
}
/** Runs the jobs; `$1` is the reporter. A failed file is reported by it, so the script succeeds. */
const script = `export BATCH_ROOT="$PWD" REPORTER="$1"
# macOS has no timeout of its own.
export LIMIT="$(command -v timeout || command -v gtimeout)"
LIMIT="\${LIMIT:+$LIMIT 280}"
one() {
	cd "$BATCH_ROOT/$(head -1 "$1")" && tail -n +2 "$1" | xargs $LIMIT node "$BATCH_ROOT/node_modules/vitest/vitest.mjs" run --maxWorkers=1 --minWorkers=1 --no-cache --testTimeout=20000 --reporter="$REPORTER" >"$1.log" 2>&1
	# One whole line per write, so lines of runs side by side never mix.
	grep --line-buffered '^@@' "$1.log"
}
export -f one
ls ${out}/jobs/* | xargs -P ${workers} -I{} bash -c 'one {}'
true
`;
writeJobs();
writeFileSync(join(out, 'tests.sh'), script);
writeFileSync(join(out, 'pictures.json'), JSON.stringify(pictures.map((job) => job.id)));
console.log(
	JSON.stringify({ files: files.length, pictures: pictures.length, safety: safety.size })
);

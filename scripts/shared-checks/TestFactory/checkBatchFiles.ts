import { writeFileSync } from 'node:fs';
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
const safety = new Set(safetySet(join(import.meta.dirname, '../../..')));
const files = checkGit(root, ['ls-files', '*.test.ts'])
	.split('\n')
	.filter((testFile) => !/(^output\/|\.e2e\.)/.test(testFile) && isLight({ testFile }, safety));
const pictures = unitJobs(root, undefined, true).filter((job) => job.shot);
/** One Vitest run per workspace, because each has its own configuration. */
function testScript() {
	const groups = new Map<string, string[]>();
	for (const file of files) {
		const workspace = file.match(/^packages\/[^/]+/)?.[0] ?? '.';
		const name = workspace === '.' ? file : file.slice(workspace.length + 1);
		groups.set(workspace, [...(groups.get(workspace) ?? []), name]);
	}
	const runs = [...groups].map(
		([workspace, names]) =>
			`(cd ${workspace} && bun x vitest run --maxWorkers=5 --minWorkers=1 --testTimeout=60000 --reporter="$1" ${names.join(' ')})`
	);
	return ['export BATCH_ROOT="$PWD"', ...runs].join('\n') + '\n';
}
writeFileSync(join(out, 'tests.sh'), testScript());
writeFileSync(join(out, 'pictures.json'), JSON.stringify(pictures.map((job) => job.id)));
console.log(
	JSON.stringify({ files: files.length, pictures: pictures.length, safety: safety.size })
);

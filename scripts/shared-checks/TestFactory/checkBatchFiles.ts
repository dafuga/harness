import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkGit } from '../checkGit';
import { unitJobs } from '../checkUnitJobs';
import { jobScript } from './checkBatchScript';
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
 * Small one-worker Vitest runs, each in its own workspace with its own configuration, so one slow
 * file holds back only its own run.
 */
function writeJobs(folder: string, names: string[]) {
	const groups = new Map<string, string[]>();
	for (const file of names) {
		const workspace = file.match(/^packages\/[^/]+/)?.[0] ?? '.';
		groups.set(workspace, [...(groups.get(workspace) ?? []), file]);
	}
	rmSync(folder, { recursive: true, force: true });
	mkdirSync(folder);
	let count = 0;
	for (const [workspace, files] of groups) {
		const parts = Math.max(1, Math.round(files.length / 12));
		for (let part = 0; part < parts; part++) {
			const chosen = files.filter((_, at) => at % parts === part);
			const text = [workspace, ...chosen.map((name) => join(root, name))].join('\n') + '\n';
			writeFileSync(join(folder, String(count++).padStart(3, '0')), text);
		}
	}
}

function writeScript(name: string, names: string[], parallel: number) {
	const folder = join(out, name);
	writeJobs(folder, names);
	writeFileSync(join(out, name + '.sh'), jobScript(folder, parallel));
}

/** A shared computer short of memory gets two runs at most. */
function freeMemory() {
	if (process.platform !== 'darwin') return 100;
	const report = execFileSync('memory_pressure', { encoding: 'utf8' });
	return Number(/free percentage: (\d+)%/.exec(report)?.[1] ?? 0);
}

const budget = freeMemory() > 35 ? workers : Math.min(2, workers);
// Types takes one of the runs and the factory tests another; the safety set gets the rest.
const listed = [...safety].filter((file) => existsSync(join(root, file)));
writeScript('safety', listed, Math.max(1, budget - 2));
writeScript(
	'factory',
	files.filter((file) => !safety.has(file)),
	1
);
writeFileSync(join(out, 'pictures.json'), JSON.stringify(pictures.map((job) => job.id)));
console.log(
	JSON.stringify({
		files: files.length,
		pictures: pictures.length,
		safety: safety.size,
		workers: budget
	})
);

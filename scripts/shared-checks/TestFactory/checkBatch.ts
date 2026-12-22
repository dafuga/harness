/**
 * The batch check: one command, lanes on both computers, compared with main's saved results.
 *
 *   bun scripts/shared-checks/TestFactory/checkBatch.ts <commit> [--save-main]
 *
 * Workers are read from ~/.local/state/harness/batch-check/workers.json ({"nuc": …, "mac": …}).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { checkGit } from '../checkGit';
import { isWorse, laneRows, type BatchRow } from './checkBatchRows';
import { blame } from './checkBatchBlame';
import { onWorker, prepare, stateDir, toolsDir, type Worker } from './checkBatchWorker';

const home = join(homedir(), '.local/state/harness/batch-check');
const reporter = 'scripts/shared-checks/TestFactory/checkBatchReporter.ts';
const lanes = [
	{ name: 'types', on: 'mac', run: 'bun x tsc --noEmit -p tsconfig.json --pretty false' },
	{
		name: 'references',
		on: 'nuc',
		run: 'bun src/cli/index.ts check-factories >/dev/null 2>&1 && echo \'@@{"id":"check-factories","ok":true}\' || echo \'@@{"id":"check-factories","ok":false}\''
	},
	{
		name: 'tests',
		on: 'nuc',
		run: `xargs bun x vitest run --maxWorkers=5 --minWorkers=1 --testTimeout=60000 --reporter=TOOLS/${reporter} < STATE/tests`
	},
	{
		name: 'pictures',
		on: 'nuc',
		run: 'bun TOOLS/src/cli/index.ts test units --units-file STATE/pictures.json'
	}
] as const;

type Workers = Record<'nuc' | 'mac', Worker>;

/** Runs every lane at once; with main's results it stops all of them at the first worse row. */
async function runAll(workers: Workers, main?: Map<string, BatchRow>) {
	const rows: BatchRow[] = [];
	const seconds: Record<string, number> = {};
	const broken: string[] = [];
	const stops: (() => void)[] = [];
	let first: BatchRow | undefined;
	await Promise.all(
		lanes.map(async (lane) => {
			const started = performance.now();
			let count = 0;
			const worker = workers[lane.on];
			const command = lane.run
				.replace('TOOLS', toolsDir(worker))
				.replace('STATE', stateDir(worker));
			const run = onWorker(worker, `cd ${worker.dir} && ${command}`, (line) => {
				for (const row of laneRows(lane.name, line)) {
					count++;
					rows.push(row);
					if (first || !main || !isWorse(row, main)) continue;
					first = row;
					for (const stop of stops) stop();
				}
			});
			stops.push(run.stop);
			const result = await run.done;
			seconds[lane.name] = Math.round((performance.now() - started) / 100) / 10;
			// Type errors are the rows of that lane, so silence there is success.
			const ran = lane.name === 'types' ? result.code === 0 || count > 0 : count > 0;
			if (!ran && !first) broken.push(lane.name + ': ' + result.tail.slice(-300));
			console.error(`${lane.name}: ${count} results, ${seconds[lane.name]} s`);
		})
	);
	return { rows, seconds, broken, first };
}

function savedMain(commit: string) {
	const exact = join(home, `main-${commit}.json`);
	const file = existsSync(exact) ? exact : join(home, 'main-latest.json');
	if (!existsSync(file)) throw Error('No saved results of main: run with --save-main first');
	const saved = JSON.parse(readFileSync(file, 'utf8')) as { commit: string; rows: BatchRow[] };
	return { commit: saved.commit, rows: new Map(saved.rows.map((row) => [row.id, row])) };
}

function timing(line: object) {
	const file = process.env.HARNESS_TIMES_FILE ?? join(home, 'times.jsonl');
	appendFileSync(file, JSON.stringify(line) + '\n');
}

async function check(commit: string, save: boolean) {
	const started = performance.now();
	const root = process.cwd();
	const sha = checkGit(root, ['rev-parse', commit + '^{commit}']);
	const workers = JSON.parse(readFileSync(join(home, 'workers.json'), 'utf8')) as Workers;
	const main = save ? undefined : savedMain(checkGit(root, ['merge-base', 'origin/main', sha]));
	const tools = checkGit(join(import.meta.dirname, '../../..'), ['rev-parse', 'HEAD']);
	const ready = await Promise.all(
		[workers.nuc, workers.mac].map((worker) => prepare(worker, sha, tools))
	);
	const prepared = (performance.now() - started) / 1000;
	const run = await runAll(workers, main?.rows);
	const tested = (performance.now() - started) / 1000 - prepared;
	const listed = ready[0].listed;
	if (!listed.safety) run.broken.push('safety set: the list is empty');
	const ran = new Set(run.rows.map((row) => row.id));
	const known = run.rows.filter((row) => !row.ok && main && !isWorse(row, main.rows)).length;
	const result = run.first ? 'fail' : run.broken.length ? 'review' : 'pass';
	const caused = run.first && main ? blame(root, main.commit, sha, run.first.id) : [];
	if (save && !run.broken.some((lane) => !lane.startsWith('safety'))) {
		const saved = JSON.stringify({ commit: sha, rows: run.rows });
		for (const name of [`main-${sha}.json`, 'main-latest.json'])
			writeFileSync(join(home, name), saved);
	}
	const total = (performance.now() - started) / 1000;
	const [nuc, mac] = ready.map((worker) => worker.times);
	const stage = (name: string) => Math.max(nuc![name] ?? 0, mac![name] ?? 0);
	timing({
		at: new Date().toISOString(),
		item: process.env.HARNESS_ITEM ?? '',
		kind: 'sweep',
		what: (save ? 'main ' : 'batch ') + sha.slice(0, 10),
		host: 'both',
		from: hostname(),
		workers: 5,
		units: ran.size,
		reused: 0,
		total_s: Math.round(total),
		stages: {
			checkout: stage('checkout'),
			install: stage('install'),
			select: stage('select'),
			tests: tested,
			compare: Math.max(0, total - prepared - tested)
		},
		lanes: run.seconds,
		slowest: [...run.rows]
			.sort((a, b) => (b.ms ?? 0) - (a.ms ?? 0))
			.slice(0, 5)
			.map((row) => ({ unit: row.id, s: Math.round(row.ms ?? 0) / 1000 })),
		result
	});
	console.log(
		JSON.stringify(
			{
				result,
				commit: sha,
				against: main?.commit,
				totalSeconds: Math.round(total),
				prepareSeconds: Math.round(prepared),
				lanes: run.seconds,
				listed,
				ran: run.rows.length,
				failingAsOnMain: known,
				worse: run.first?.id,
				causedBy: caused,
				noResult: run.broken
			},
			null,
			1
		)
	);
	return result === 'pass' || save ? 0 : 1;
}

const [commit, flag] = process.argv.slice(2);
if (!commit) throw Error('Usage: checkBatch.ts <commit> [--save-main]');
mkdirSync(home, { recursive: true });
process.exit(await check(commit, flag === '--save-main'));

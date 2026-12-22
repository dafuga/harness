/**
 * The batch check: one command, warm lanes on the NUC, compared with main's saved results.
 *
 *   bun scripts/shared-checks/TestFactory/checkBatch.ts <commit> [--save-main] [--lanes=a,b]
 *
 * Workers are read from ~/.local/state/harness/batch-check/workers.json ({"nuc": …}).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { checkGit } from '../checkGit';
import { isWorse, laneRows, notPassing, perPage, verdict, type BatchRow } from './checkBatchRows';
import { blame } from './checkBatchBlame';
import {
	alsoRunning,
	onWorker,
	picturesDir,
	prepare,
	quote,
	stateDir,
	toolsDir,
	type Worker
} from './checkBatchWorker';

const home = join(homedir(), '.local/state/harness/batch-check');
const reporter = 'scripts/shared-checks/TestFactory/checkBatchReporter.ts';
const lanes = [
	{ name: 'types', on: 'mac', run: 'bun x tsc --noEmit -p tsconfig.json --pretty false' },
	{ name: 'safety', on: 'mac', run: `bash STATE/safety.sh TOOLS/${reporter}` },
	{
		name: 'pictures',
		on: 'nuc',
		run: 'HARNESS_UNIT_POOL_EPHEMERAL=1 bun TOOLS/src/cli/index.ts test units --units-file STATE/pictures.json'
	},
	{ name: 'factory', on: 'nuc', run: `bash STATE/factory.sh TOOLS/${reporter}` },
	{
		name: 'references',
		on: 'nuc',
		run: 'bun src/cli/index.ts plan check-factories >/dev/null 2>&1 && echo \'@@{"id":"check-factories","ok":true}\' || echo \'@@{"id":"check-factories","ok":false}\''
	}
] as const;

type Workers = Record<'nuc' | 'mac', Worker>;
type Lane = (typeof lanes)[number];

/** Runs every lane at once; with main's results it stops all of them at the first worse row. */
async function runAll(workers: Workers, chosen: Lane[], main?: Map<string, BatchRow>) {
	const rows: BatchRow[] = [];
	const lanesRows: Record<string, BatchRow[]> = {};
	const seconds: Record<string, number> = {};
	const broken: string[] = [];
	const stops: (() => void)[] = [];
	let first: BatchRow | undefined;
	const runLane = async (lane: Lane) => {
		// Kept in full: a lane that gives no result has to say why.
		const log = join(home, 'lane-' + lane.name + '.log');
		writeFileSync(log, '');
		const worker = workers[lane.on];
		// Waiting for a free slot is not the lane's time: the clock starts when it does.
		let started = performance.now();
		let count = 0;
		const dir = lane.name === 'pictures' ? picturesDir(worker) : worker.dir;
		const command = lane.run.replace('TOOLS', toolsDir(worker)).replace('STATE', stateDir(worker));
		const gated = worker.slot
			? `${worker.slot} bash -c ${quote('echo @start; ' + command)}`
			: command;
		const run = onWorker(worker, `cd ${dir} && ${gated}`, (line) => {
			if (line === '@start') started = performance.now();
			appendFileSync(log, line + '\n');
			for (const row of laneRows(lane.name, line)) {
				count++;
				rows.push(row);
				(lanesRows[lane.name] ??= []).push(row);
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
		if (!ran && !first) {
			broken.push(`${lane.name}: ${result.tail.slice(-300)} (all of it: ${log})`);
			console.error(broken.at(-1));
		}
		console.error(`${lane.name}: ${count} results, ${seconds[lane.name]} s`);
	};
	// Lanes run side by side; a computer with a slot takes one at a time.
	await Promise.all(
		Object.entries(workers).map(async ([name, worker]) => {
			const own = chosen.filter((lane) => lane.on === name);
			if (!worker.slot) return void (await Promise.all(own.map(runLane)));
			for (const lane of own) if (!first) await runLane(lane);
		})
	);
	return { rows, lanesRows, seconds, broken, first };
}

/** Main's saved results, kept lane by lane: the Mac and the NUC are measured when each is free. */
function savedMain(commit: string) {
	const file = join(home, `main-${commit}.json`);
	if (!existsSync(file))
		throw Error(`No saved results of main at ${commit}: run it with --save-main`);
	const saved = JSON.parse(readFileSync(file, 'utf8')) as { lanes: Record<string, BatchRow[]> };
	return { commit, lanes: saved.lanes };
}

function saveMain(
	commit: string,
	run: { lanesRows: Record<string, BatchRow[]>; broken: string[] }
) {
	const file = join(home, `main-${commit}.json`);
	const lanesSaved = existsSync(file) ? savedMain(commit).lanes : {};
	for (const [name, rows] of Object.entries(run.lanesRows))
		if (
			!run.broken.some((lane) => lane.startsWith(name + ':')) &&
			!rows.some((row) => row.why === 'not-finished')
		)
			lanesSaved[name] = rows;
	writeFileSync(file, JSON.stringify({ commit, lanes: lanesSaved }));
}

function timing(line: object) {
	const file = process.env.HARNESS_TIMES_FILE ?? join(home, 'times.jsonl');
	appendFileSync(file, JSON.stringify(line) + '\n');
}

async function check(commit: string, save: boolean, only?: string) {
	const started = performance.now();
	const root = process.cwd();
	const sha = checkGit(root, ['rev-parse', commit + '^{commit}']);
	const workers = JSON.parse(readFileSync(join(home, 'workers.json'), 'utf8')) as Workers;
	// Only the chosen lanes are compared, each with what main gave in that lane.
	const base = save ? undefined : savedMain(checkGit(root, ['merge-base', 'origin/main', sha]));
	const main =
		base &&
		new Map(
			(wanted ?? lanes.map((lane) => lane.name)).flatMap((name) =>
				(base.lanes[name] ?? []).map((row) => [row.id, row] as const)
			)
		);
	const tools = checkGit(join(import.meta.dirname, '../../..'), ['rev-parse', 'HEAD']);
	const wanted = only?.split(',');
	const chosen = lanes.filter((lane) => !wanted || wanted.includes(lane.name));
	// Only the computers this run uses are prepared.
	const used = [...new Set(chosen.map((lane) => lane.on))];
	const readied = await Promise.all(used.map((name) => prepare(workers[name], sha, tools)));
	const slowest = (stage: string) => Math.max(...readied.map((ready) => ready.times[stage] ?? 0));
	const prepared = (performance.now() - started) / 1000;
	// What else had the computer, so a slow or failed run can be read correctly.
	const others = await Promise.all(used.map((name) => alsoRunning(workers[name])));
	const run = await runAll(workers, chosen, main);
	const tested = (performance.now() - started) / 1000 - prepared;
	const listed = readied[0]!.listed;
	if (!listed.safety) run.broken.push('safety set: the list is empty');
	const ran = new Set(run.rows.map((row) => row.id));
	const known = run.rows.filter((row) => !row.ok && main && !isWorse(row, main)).length;
	const unsaved = base ? chosen.filter((lane) => !base.lanes[lane.name]) : [];
	for (const lane of unsaved) run.broken.push(lane.name + ': main has no saved results of it');
	const result = verdict(run, main, !!only);
	const caused = run.first && base ? blame(root, base.commit, sha, run.first.id) : [];
	if (save) saveMain(sha, run);
	const total = (performance.now() - started) / 1000;
	timing({
		at: new Date().toISOString(),
		item: process.env.HARNESS_ITEM ?? '',
		kind: 'sweep',
		what: (save ? 'main ' : 'batch ') + sha.slice(0, 10),
		host: used.join('+'),
		from: hostname(),
		workers: Math.max(...readied.map((ready) => ready.listed.workers)),
		units: ran.size,
		reused: 0,
		total_s: Math.round(total),
		stages: {
			checkout: slowest('checkout'),
			install: slowest('install'),
			select: slowest('select'),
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
				against: base?.commit,
				totalSeconds: Math.round(total),
				prepareSeconds: Math.round(prepared),
				lanes: run.seconds,
				listed,
				ran: run.rows.length,
				passed: run.rows.filter((row) => row.ok).length,
				notPassing: notPassing(run.rows),
				alsoRunning: Object.fromEntries(used.map((name, at) => [name, others[at]])),
				pages: perPage(run.rows),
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

const [commit, ...flags] = process.argv.slice(2);
if (!commit) throw Error('Usage: checkBatch.ts <commit> [--save-main] [--lanes=a,b]');
mkdirSync(home, { recursive: true });
const only = flags.find((flag) => flag.startsWith('--lanes='))?.slice(8);
process.exit(await check(commit, flags.includes('--save-main'), only));

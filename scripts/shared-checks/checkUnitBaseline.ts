import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { checkGit } from './checkGit';
import { needsBaseline } from './checkUnitGate';
import { shareQueue } from './checkUnitPeer';
import { readSocketStatus } from './checkUnitPoolRegistry';
import type { Receipt, UnitJob } from './checkUnitProtocol.types';
import { readScores, recordScores, scoreHost, toScore, TreeScores } from './checkUnitScores';
import { lastingCheckout, unitStateHome } from './checkUnitCheckout';
import { socketPath } from './checkUnitBroker';
import type { LocalRunner } from './checkUnitBaseline.types';
export type { LocalRunner } from './checkUnitBaseline.types';

/** The supervised pool follows main, so it usually serves the base commit already. */
async function baseCheckout(root: string, base: string) {
	const main = join(unitStateHome(), 'main');
	const pool = await readSocketStatus(socketPath(main));
	if (pool?.pin === base && pool.ready > 0) return { directory: main, release: () => {} };
	return lastingCheckout(root, 'base', base);
}

/**
 * Score the base commit for every result the gate has to compare. Results come from the same
 * computer as the changed commit's, because fonts differ between computers.
 */
export async function baseScores(
	root: string,
	home: string,
	input: {
		base: string;
		jobs: readonly UnitJob[];
		rows: readonly Receipt[];
		targets: ReadonlySet<string>;
	},
	runLocal: LocalRunner
): Promise<{ scores: TreeScores; unmatched: string[] }> {
	const { base, rows, targets } = input;
	const tree = checkGit(root, ['rev-parse', base + '^{tree}']);
	const stored = readScores(home, tree);
	const byId = new Map(input.jobs.map((job) => [job.id, job]));
	const wanted = rows.filter((row) => {
		const job = byId.get(row.id);
		return job && needsBaseline(row, job, targets) && !stored.get(row.id, scoreHost(row));
	});
	if (!wanted.length) return { scores: stored, unmatched: [] };
	const measured: Receipt[] = [];
	const checkout = await baseCheckout(root, base);
	try {
		const queue = await measure(checkout.directory, base, { wanted, measured }, runLocal);
		const scores = measured.map(toScore);
		recordScores(home, tree, scores);
		return {
			scores: new TreeScores([...stored.rows(), ...scores]),
			unmatched: queue.map((job) => job.id)
		};
	} finally {
		checkout.release();
	}
}

// The broker loads its checkout's generator. A fresh process also avoids cached imports
// when the same base directory is reused for another revision.
export function baselineJobs(checkout: string, ids: string[]): Map<string, UnitJob> {
	const script = `
		import { unitJobs } from './scripts/shared-checks/checkUnitJobs.ts';
		const wanted = new Set(await Bun.stdin.json());
		const jobs = unitJobs(process.cwd(), undefined, true).filter(job => wanted.has(job.id));
		process.stdout.write(JSON.stringify(jobs));
	`;
	const output = execFileSync('bun', ['-e', script], {
		cwd: checkout,
		input: JSON.stringify(ids),
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024
	});
	const jobs: UnitJob[] = JSON.parse(output);
	return new Map(jobs.map((job) => [job.id, job]));
}

/** Returns the jobs the other computer did not finish. */
async function measure(
	checkout: string,
	base: string,
	{ wanted, measured }: { wanted: Receipt[]; measured: Receipt[] },
	runLocal: LocalRunner
) {
	const catalog = baselineJobs(checkout, wanted.map((row) => row.id));
	const pick = (remote: boolean) =>
		wanted.flatMap((row) => (!!row.host === remote ? (catalog.get(row.id) ?? []) : []));
	const queue = pick(true);
	const local = pick(false);
	await Promise.all([
		queue.length ? shareQueue(base, false, queue, [], measured).catch(() => undefined) : undefined,
		local.length
			? runLocal(checkout, base, local).then((result) => measured.push(...result))
			: undefined
	]);
	return queue;
}

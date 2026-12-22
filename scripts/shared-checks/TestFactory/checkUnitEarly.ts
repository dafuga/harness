import { baseScores, type LocalRunner } from '../checkUnitBaseline';
import type { Receipt, UnitJob } from '../checkUnitProtocol.types';
import { sweep } from './checkUnitEvents';

type Compare = {
	root: string;
	home: string;
	base: string;
	jobs: UnitJob[];
	targets: ReadonlySet<string>;
	run: LocalRunner;
};

/**
 * Score main for a red code file as soon as it is red. The gate reads the stored score later and
 * measures whatever is missing, so a failure here changes nothing. Pictures wait for the gate:
 * each early one would start a second browser pool.
 */
export function earlyCompare(input: Compare, measure = baseScores) {
	const byId = new Map(input.jobs.map((job) => [job.id, job]));
	const seen = new Set<string>();
	let queue: Receipt[] = [];
	let working: Promise<void> | undefined;
	let spentMs = 0;
	async function drain() {
		while (queue.length) {
			const rows = queue;
			queue = [];
			const started = performance.now();
			const { root, home, base, jobs, targets, run } = input;
			await sweep
				.exit(() => measure(root, home, { base, jobs, rows, targets }, run))
				.catch((error: Error) => console.error('Early comparison failed: ' + error.message));
			spentMs += performance.now() - started;
		}
		working = undefined;
	}
	return {
		add(rows: readonly Receipt[]) {
			for (const row of rows) {
				if (!row.error || row.host || !byId.get(row.id)?.testFile || seen.has(row.id)) continue;
				seen.add(row.id);
				queue.push(row);
			}
			if (queue.length) working ??= drain();
		},
		async settled() {
			await working;
			return spentMs;
		}
	};
}

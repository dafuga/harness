import { runVitestFiles } from '../checkUnitThread';
import type { Receipt, UnitJob, UnitSelection } from '../checkUnitProtocol.types';
import { scoreHost } from '../checkUnitScores';
import { earlyCompare } from './checkUnitEarly';
import { sweep } from './checkUnitEvents';
import { unitProgress } from './checkUnitProgress';

export type SweepOptions = UnitSelection & { workers?: string };

/** A full sweep runs a fixed number of Vitest workers: 4 on the Mac, 6 on the NUC. */
export const sweepWorkers = (platform = process.platform) => (platform === 'darwin' ? 4 : 6);

export function fixedWorkers(value: string | undefined, full = false) {
	if (value === undefined) return full ? sweepWorkers() : undefined;
	const workers = Number(value);
	if (!Number.isInteger(workers) || workers < 1) throw Error('Invalid worker count');
	return workers;
}

type Sweep = {
	root: string;
	home: string;
	tree: string;
	jobs: UnitJob[];
	options: SweepOptions;
};

/** One run's saved results, progress lines and early comparison with main. */
export function startSweep({ root, home, tree, jobs, options }: Sweep) {
	const mode = options.design ? 'design' : 'units';
	const progress = options.trial
		? undefined
		: unitProgress(home, { tree, host: scoreHost({}), mode });
	const early =
		options.against && !options.trial
			? earlyCompare({
					root,
					home,
					base: options.against,
					jobs,
					targets: new Set(options.target ?? []),
					run: (checkout, _pin, files) => runVitestFiles(checkout, files)
				})
			: undefined;
	const context = {
		workers: fixedWorkers(options.workers, options.full),
		groups: { done: 0, total: 0 },
		files: { done: 0, total: 0 },
		save(rows: readonly Receipt[], final: boolean) {
			progress?.save(rows, final);
			if (final) early?.add(rows);
		}
	};
	return {
		/** Results a stopped run of this tree already measured here. */
		resumed(pending: UnitJob[]) {
			const rows = progress?.resumed(pending, !!(options.against || options.design)) ?? [];
			if (rows.length) console.error(`Resumed ${rows.length} results from ${progress!.path}`);
			early?.add(rows);
			return rows;
		},
		run: <T>(work: () => Promise<T>) => sweep.run(context, work),
		settled: async () => (await early?.settled()) ?? 0,
		finish: (valid: boolean) => progress?.finish(valid)
	};
}

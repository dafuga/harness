import { readFileSync } from 'node:fs';
import { checkGit } from '../checkGit';
import type { branchState } from '../checkUnitHistory';
import { unitJobs } from '../checkUnitJobs';
import type { Receipt, UnitJob, UnitSelection } from '../checkUnitProtocol.types';

/** Whether only some units are asked for. Refuses filters that conflict or would select nothing. */
export function isPartial(options: UnitSelection): boolean {
	const filters = [options.pages, options.units, options.changed];
	const partial = filters.some(Boolean) || options.only !== undefined || options.base !== undefined;
	if (options.changed?.length === 0 || options.only === '') throw Error('Empty unit filter');
	if (options.share !== undefined && options.share !== 'all') throw Error('Expected --share all');
	if (options.full && partial) throw Error('Full runs cannot be filtered');
	return partial;
}

export function changedFiles(
	root: string,
	options: UnitSelection,
	state: ReturnType<typeof branchState>,
	base: string | undefined
) {
	if (options.base === undefined) return options.changed ?? (base ? state.changed : undefined);
	if (!/^[a-f0-9]{40}$/.test(options.base)) throw Error('Expected a full base SHA');
	checkGit(root, ['merge-base', '--is-ancestor', options.base, state.head]);
	return checkGit(root, ['diff', '--no-renames', '--name-only', '-z', options.base, state.head])
		.split('\0')
		.filter(Boolean);
}

/** Unit names from the file of `--units-file`, which can be longer than a command line. */
export function chosenUnits(file: string | undefined): string[] | undefined {
	return file ? (JSON.parse(readFileSync(file, 'utf8')) as string[]) : undefined;
}

/** Units the caller already chose. An unknown name is an error, never a silent skip. */
export function chosenJobs(root: string, ids: string[]) {
	const wanted = new Set(ids);
	const jobs = unitJobs(root, undefined, true).filter((job) => wanted.delete(job.id));
	if (wanted.size) throw Error('Unknown units: ' + [...wanted].slice(0, 5).join(', '));
	return jobs;
}

/** Results from earlier runs on the same content, so a caller can tell reused from missing. */
export function reusedRows(jobs: UnitJob[], pending: UnitJob[], known: Receipt[]): Receipt[] {
	const ran = new Set(pending.map((job) => job.id));
	const scored = new Map(known.map((row) => [row.id, row]));
	return jobs.flatMap((job) =>
		ran.has(job.id) ? [] : [scored.get(job.id) ?? { id: job.id, elapsedMs: 0 }]
	);
}

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { checkGit } from '../checkGit';
import type { branchState } from '../checkUnitHistory';
import { unitJobs } from '../checkUnitJobs';
import type { UnitJob, UnitSelection } from '../checkUnitProtocol.types';

/** `shard` is `k/n`: run only the kth of n equal parts. */
type ShardSelection = UnitSelection & { shard?: string };

/** Whether only some units are asked for. Refuses filters that conflict or would select nothing. */
export function isPartial(options: ShardSelection): boolean {
	const filters = [options.pages, options.units, options.changed];
	const narrowed = [options.only, options.base].some((value) => value !== undefined);
	const partial = filters.some(Boolean) || narrowed;
	if (options.changed?.length === 0 || options.only === '') throw Error('Empty unit filter');
	if (options.share !== undefined && options.share !== 'all') throw Error('Expected --share all');
	if (options.full && partial) throw Error('Full runs cannot be filtered');
	// A part of a full run is not a filtered run, but it alone never advances history.
	return partial || options.shard !== undefined;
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

let note: { shard?: { index: number; of: number; selected: string; count: number } } = {};
/** What the receipt of a part says about the whole run it belongs to. */
export const shardNote = () => note;

/**
 * Part `k/n` of the chosen units. Every part sorts them the same way and takes every nth, so the
 * slow command line tests are spread out and no unit is in two parts or in none.
 */
export function shard(jobs: UnitJob[], { shard: part }: ShardSelection): UnitJob[] {
	if (part === undefined) return jobs;
	const [index, of] = /^(\d+)\/(\d+)$/.exec(part)?.slice(1).map(Number) ?? [];
	if (!index || !of || index > of) throw Error('Expected --shard k/n');
	const slow = (job: UnitJob) => Number(!job.testFile?.endsWith('.e2e.test.ts'));
	const sorted = [...jobs].sort((a, b) => slow(a) - slow(b) || (a.id < b.id ? -1 : 1));
	const selected = createHash('sha256')
		.update(sorted.map((job) => job.id).join('\n'))
		.digest('hex');
	note = { shard: { index, of, selected, count: jobs.length } };
	return sorted.filter((_, i) => i % of === index - 1);
}

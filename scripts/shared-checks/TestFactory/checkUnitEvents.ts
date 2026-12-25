import { AsyncLocalStorage } from 'node:async_hooks';
import { basename } from 'node:path';
import type { Receipt } from '../checkUnitProtocol.types';

/** What one run hears from its workers. Base runs and the peer's own process have none. */
export type SweepContext = {
	/** `final` is false while the group of a finished file is still running. */
	save: (rows: readonly Receipt[], final: boolean) => void;
	groups: { done: number; total: number };
	files: { done: number; total: number };
	/** Asked-for Vitest workers; free memory and cores still bound them. */
	workers?: number;
	/** The peer's own run prints nothing: the coordinator reports its groups. */
	quiet?: boolean;
};

export const sweep = new AsyncLocalStorage<SweepContext>();

export const saveRows = (rows: readonly Receipt[], final = true) =>
	sweep.getStore()?.save(rows, final);

export function reportGroup(
	rows: readonly Receipt[],
	info: { startedAt: number; workers: string }
) {
	const context = sweep.getStore();
	if (!context || context.quiet) return;
	const red = rows.filter((row) => row.error).map((row) => basename(row.id));
	const seconds = Math.round((performance.now() - info.startedAt) / 1000);
	const { groups, files } = context;
	files.done += rows.length;
	process.stderr.write(
		`files ${files.done}/${files.total}, ${info.workers} ` +
			`(group ${Math.min(groups.done + 1, groups.total)} of ${groups.total}): ${seconds}s, ` +
			(red.length ? `${red.length} red: ${red.join(', ')}` : 'no red files') +
			'\n'
	);
}

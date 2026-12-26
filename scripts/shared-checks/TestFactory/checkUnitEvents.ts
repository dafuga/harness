import { AsyncLocalStorage } from 'node:async_hooks';
import { basename } from 'node:path';
import type { Receipt } from '../checkUnitProtocol.types';
import type { SweepContext } from './checkUnitEvents.types';
export type { SweepContext } from './checkUnitEvents.types';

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

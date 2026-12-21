import { setTimeout as delay } from 'node:timers/promises';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { Link, Term } from './trackerJobsLease.types';

export const wakeCursor = (
	link: Link,
	store: TrackerNativeRuntimeService['store'],
	cursor: number
) => store.getMeta('pull_cursor') === String(cursor) && link.interruptPull?.();

const cursorWaits = [50, 150, 300, 500, 1000];

function readCursor(store: TrackerNativeRuntimeService['store'], db_id: string) {
	const value = store.getMeta('pull_cursor');
	if (value === null || store.getMeta('hub_db_id') !== db_id)
		throw new Error('Tracker journal changed');
	return Number(value);
}

const waitCursor = (ms: number, signal: AbortSignal, term?: Term) =>
	delay(ms, undefined, { signal: term?.signal ?? signal }).catch((error: unknown) => {
		if (signal.aborted || !term || term.valid()) throw error;
	});

// A push can beat any request to the hub. Retry cursor denials only after new ops.
export async function* cursors(
	store: TrackerNativeRuntimeService['store'],
	db_id: string,
	signal: AbortSignal,
	term?: Term
) {
	let [previous, idle, attempts] = [-1, 0, 0];
	const limit = term ? 18 : cursorWaits.length + 1;
	while (attempts < limit && idle < cursorWaits.length) {
		if (attempts || idle) await waitCursor(cursorWaits[idle], signal, term);
		if (term && !term.valid()) return;
		const cursor = readCursor(store, db_id);
		if (cursor > previous) {
			[previous, idle, attempts] = [cursor, 0, attempts + 1];
			yield cursor;
		} else idle++;
	}
}

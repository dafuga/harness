// @harness-uid u_sbz3zzk4fx
import type { QueueStallWatch } from './sharedCheck.types';
import { Database } from 'bun:sqlite';
import { hostname } from 'node:os';
import { join } from 'node:path';

export const queueStallAlertMs = 30 * 60_000;
const repeatAlertMs = 60 * 60_000;

/**
 * A waiting client raises one Chief of Staff alert per stall (shared through the
 * queue database, repeated at most hourly) when nothing has finished for the limit.
 */
export async function alertStalledQueue(watch: QueueStallWatch): Promise<boolean> {
	const db = new Database(join(watch.home, 'queue.sqlite'));
	try {
		db.exec('PRAGMA busy_timeout=5000');
		const claim = db.transaction(() => claimStallAlert(db, watch)).immediate();
		if (!claim) return false;
		await watch.alert(watch.item, stallText(claim.pending, claim.minutes));
		return true;
	} finally {
		db.close();
	}
}

function claimStallAlert(db: Database, watch: QueueStallWatch) {
	const pending =
		db.query<{ n: number }, []>('SELECT count(*) AS n FROM requests WHERE result IS NULL').get()
			?.n ?? 0;
	if (!pending) return undefined;
	const finished = progressAt(db, 'finished') ?? 0;
	const since = Math.max(finished, watch.waitingSince);
	if (watch.now - since < (watch.limitMs ?? queueStallAlertMs)) return undefined;
	const alerted = progressAt(db, 'alerted');
	if (alerted !== undefined && alerted > finished && watch.now - alerted < repeatAlertMs)
		return undefined;
	db.query("INSERT OR REPLACE INTO queue_progress VALUES ('alerted', ?)").run(watch.now);
	return { pending, minutes: Math.round((watch.now - since) / 60_000) };
}

function progressAt(db: Database, key: string): number | undefined {
	return (
		db.query<{ at: number }, [string]>('SELECT at FROM queue_progress WHERE key = ?').get(key)
			?.at ?? undefined
	);
}

function stallText(pending: number, minutes: number): string {
	return [
		`Shared check queue on ${hostname()} has finished nothing for ${minutes} min with ${pending} requests waiting.`,
		'Clean the live queue: stop check clients whose caller is gone (an ancestor reparented to pid 1), then confirm requests finish again.',
		'Cancelling a request does not stop its process.'
	].join(' ');
}

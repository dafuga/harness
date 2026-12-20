// @harness-uid u_sbz3zzk4fx
import {
	finishHeadAttempt,
	headDemotionText,
	startHeadAttempt,
	type DemotedRequest
} from './checkHeadGuard';
import type { QueueStallWatch } from './sharedCheck.types';
import type { Database } from 'bun:sqlite';
import { openCheckSqlite } from './checkSqlite';
import { hostname } from 'node:os';
import { join } from 'node:path';

export const queueStallAlertMs = 30 * 60_000;
const repeatAlertMs = 60 * 60_000;

/**
 * A waiting client raises one Chief of Staff alert per stall (shared through the
 * queue database, repeated at most hourly) when nothing has finished for the limit.
 */
export async function alertStalledQueue(watch: QueueStallWatch): Promise<boolean> {
	const db = openCheckSqlite(join(watch.home, 'queue.sqlite'));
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

/** Refresh a short-lived marker so a dead worker cannot report a running check indefinitely. */
export function markChecking(
	home: string,
	batch: { id: string }[],
	onDemote: (entry: DemotedRequest, message: string) => void = defaultDemoteAlert
) {
	const db = openCheckSqlite(join(home, 'queue.sqlite'));
	db.exec('PRAGMA busy_timeout=5000');
	const ids = batch.map(({ id }) => id);
	const keys = ids.map((id) => 'running:' + id);
	const report = (entries: DemotedRequest[]) => {
		for (const entry of entries) onDemote(entry, headDemotionText(entry));
	};
	try {
		report(startHeadAttempt(db, ids));
	} catch {
		/* Guard bookkeeping must not interrupt checks. */
	}
	const refresh = db.transaction(() => {
		const update = db.query('INSERT OR REPLACE INTO queue_progress VALUES (?,?)');
		for (const key of keys) update.run(key, Date.now());
	});
	const heartbeat = () => {
		try {
			refresh();
		} catch {
			/* A busy progress table must not interrupt checks. */
		}
	};
	heartbeat();
	const timer = setInterval(heartbeat, 15000);
	return () => {
		clearInterval(timer);
		try {
			report(finishHeadAttempt(db, ids));
			for (const key of keys) db.query('DELETE FROM queue_progress WHERE key=?').run(key);
		} catch {
			/* Heartbeats expire even when cleanup fails. */
		} finally {
			db.close();
		}
	};
}

function defaultDemoteAlert(_entry: DemotedRequest, message: string): void {
	console.error(message);
}

/** Report this request independently of the queue-wide no-progress alarm. */
export function watchCheckRequest(
	home: string,
	request: { id: string; item?: string },
	alert: QueueStallWatch['alert'],
	now = Date.now
) {
	const start = now();
	let last = '';
	return async () => {
		const { item, id } = request;
		if (!item || now() - start <= 600000) return;
		const db = openCheckSqlite(join(home, 'queue.sqlite'));
		try {
			const at = progressAt(db, 'running:' + id);
			const stage = at !== undefined && Date.now() - at < 60000 ? 'check running' : 'queued';
			if (stage === last) return;
			await alert(
				item,
				`Shared check ${id} on ${hostname()} after ${Math.floor((now() - start) / 60000)} minutes: ${stage}.`
			);
			last = stage;
		} finally {
			db.close();
		}
	};
}

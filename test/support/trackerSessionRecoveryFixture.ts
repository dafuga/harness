import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { expect } from '../verificationExpect';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import { trackerHostCapacityHold } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission';

export async function verifyRecoveryRetryAlerts({
	host,
	itemId,
	now
}: {
	host: string;
	itemId: string;
	now: number;
}) {
	const database = new DatabaseSync(':memory:');
	let at = now;
	const store = new TrackerPersistenceService(database, host, { now: () => at });
	new TrackerDispatchRepository(store);
	const items = new TrackerItemReadRepository(database);
	const launch = vi.fn(async () => ({ status: 'held' as const, reason: 'fixture launch failed' }));
	launch.mockResolvedValueOnce({ status: 'held', reason: trackerHostCapacityHold });
	const signal = new AbortController().signal;
	const tick = () => {
		const rows = items.list();
		return applyTrackerSessionHealth(
			store,
			readTrackerSessionHealth(store, rows, { panes: [], now: at }),
			{ now: at, items: rows, launch },
			signal
		);
	};
	try {
		store.appendLocal({
			itemId,
			fields: {
				title: 'Resume crashed work',
				status: 'in_progress',
				computer: host,
				auto: 'old-token'
			}
		});
		seedEndedReceipt(database, { itemId, now, outcome: 'failed', reason: 'provider crashed' });
		await tick();
		expect.soft(store.getMeta('watchdog_alerts')).toBeNull();
		for (const attempt of [1, 2, 3]) {
			at += 120_000;
			await tick();
			expect(launch).toHaveBeenCalledTimes(attempt + 1);
			const alerts = Object.values(
				JSON.parse(store.getMeta('watchdog_alerts') ?? '{}') as Record<string, { kind: string }>
			);
			expect.soft(alerts.map(({ kind }) => kind)).toEqual(attempt === 3 ? ['recovery-failed'] : []);
		}
		expectRecoveryNotes(items.getStored(itemId));
	} finally {
		database.close();
	}
}

function expectRecoveryNotes(item: ReturnType<TrackerItemReadRepository['getStored']>) {
	expect(item.notes_log.map(({ text }) => text)).toEqual(
		expect.arrayContaining([
			expect.stringContaining('waiting for a free host session slot'),
			expect.stringContaining('Relaunch 1/3 failed'),
			expect.stringContaining('Relaunch 2/3 failed')
		])
	);
	expect(item.status).toBe('blocked');
}

export function seedEndedReceipt(
	db: DatabaseSync,
	{ itemId, now, outcome, reason }: { itemId: string; now: number; outcome: string; reason: string }
) {
	db.prepare(
		`INSERT INTO runs (item_id, auto_token, rung, cli, model, state, outcome, failure_reason, queued_at, started_at, ended_at)
		VALUES (?, 'old-token', 'sol', 'codex', 'gpt-6.2-sol', 'finished', ?, ?, ?, ?, ?)`
	).run(itemId, outcome, reason, now - 700_000, now - 690_000, now - 60_000);
}

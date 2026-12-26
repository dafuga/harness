import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { expect } from '../verificationExpect';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import type { TrackerWatchdogLaunch } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealth.types';
import type { ManualFields } from './trackerManualLivenessFixture.types';
export type { ManualFields } from './trackerManualLivenessFixture.types';

const minuteMs = 60_000;
const signal = new AbortController().signal;

export function manualSessionFixture(
	fields: ManualFields,
	seed: { due?: string; never?: boolean; activityAt?: number }
) {
	const database = new DatabaseSync(':memory:');
	let at = fields.now - 120 * minuteMs;
	const store = new TrackerPersistenceService(database, fields.host, { now: () => at });
	const items = new TrackerItemReadRepository(database);
	store.appendLocal({
		itemId: fields.itemId,
		fields: {
			title: 'Manually owned desktop work',
			status: 'in_progress',
			kind: 'task',
			computer: fields.host,
			notes: 'A short brief',
			launch_source: 'manual',
			...(seed.due && { due: seed.due }),
			...(seed.never && { schedule_off: 1, schedule_never: '1' })
		}
	});
	store.appendLocal({
		itemId: fields.itemId,
		fields: { 'note+': 'Manually launched Codex session per Daniel. Continue the work.' }
	});
	if (seed.activityAt !== undefined) {
		at = seed.activityAt;
		store.appendLocal({
			itemId: fields.itemId,
			fields: { 'note+': 'session heartbeat: working' }
		});
	}
	const tick = (launch?: TrackerWatchdogLaunch) => {
		const rows = items.list();
		return applyTrackerSessionHealth(
			store,
			readTrackerSessionHealth(store, rows, { panes: [], now: at }),
			{ now: at, items: rows, launch },
			signal
		);
	};
	return {
		database,
		store,
		items,
		tick,
		issues: () => readTrackerSessionHealth(store, items.list(), { panes: [], now: at }),
		setAt: (value: number) => {
			at = value;
		}
	};
}

export async function verifyLiveManualSession(fields: ManualFields) {
	const t0 = fields.now - 120 * minuteMs;
	const fixture = manualSessionFixture(fields, { activityAt: t0 + 25 * minuteMs });
	try {
		fixture.setAt(t0 + 30 * minuteMs);
		expect(fixture.issues().filter(({ item_id }) => item_id === fields.itemId)).toEqual([]);
		const launch = vi.fn(async () => ({
			status: 'requested' as const,
			intent: { token: 'fixture-token', source: 'recovery' as const, target: null }
		}));
		await fixture.tick(launch);
		expect(launch).not.toHaveBeenCalled();
		expect(fixture.items.getStored(fields.itemId).status).toBe('in_progress');
		expect(fixture.store.getMeta('watchdog_alerts')).toBeNull();
	} finally {
		fixture.database.close();
	}
}

export function verifyExpiredManualLivenessVisible(fields: ManualFields) {
	const t0 = fields.now - 120 * minuteMs;
	const lastSignal = t0 + 5 * minuteMs;
	const fixture = manualSessionFixture(fields, {
		activityAt: lastSignal,
		due: new Date(t0 - 60 * minuteMs).toISOString()
	});
	try {
		fixture.setAt(t0 + 60 * minuteMs);
		expect(fixture.issues()).toContainEqual(
			expect.objectContaining({
				item_id: fields.itemId,
				kind: 'manual-liveness-unknown',
				recover: false,
				reason: expect.stringContaining(
					`last start or heartbeat ${new Date(lastSignal).toISOString()}, expired after 30 minutes`
				)
			})
		);
	} finally {
		fixture.database.close();
	}
}

export async function verifyUnknownManualLivenessAlertsOnce(fields: ManualFields) {
	const fixture = manualSessionFixture(fields, {
		due: new Date(fields.now - 180 * minuteMs).toISOString()
	});
	try {
		fixture.database.prepare('DELETE FROM item_notes WHERE item_id = ?').run(fields.itemId);
		const launch = vi.fn(async () => ({
			status: 'requested' as const,
			intent: { token: 'fixture-token', source: 'recovery' as const, target: null }
		}));
		for (const minutes of [-60, -59, -30, 0]) {
			fixture.setAt(fields.now + minutes * minuteMs);
			await fixture.tick(launch);
		}
		expect(launch).not.toHaveBeenCalled();
		const item = fixture.items.getStored(fields.itemId);
		expect(item.status).toBe('in_progress');
		const told = item.notes_log.filter(({ text }) =>
			text.startsWith('watchdog manual-liveness-unknown:')
		);
		expect(told).toHaveLength(1);
		expect(told[0].text).toContain('session heartbeat:');
		expect(Object.keys(JSON.parse(fixture.store.getMeta('watchdog_alerts') ?? '{}'))).toEqual([
			`${fields.itemId}:manual-liveness-unknown`
		]);
	} finally {
		fixture.database.close();
	}
}

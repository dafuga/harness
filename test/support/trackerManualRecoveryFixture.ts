import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { expect } from '../verificationExpect';
import { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import { manualSessionFixture, type ManualFields } from './trackerManualLivenessFixture';

const minuteMs = 60_000;
const signal = new AbortController().signal;

function recordStop(
	fixture: ReturnType<typeof manualSessionFixture>,
	fields: ManualFields,
	at: number
) {
	fixture.setAt(at);
	fixture.store.appendLocal({
		itemId: fields.itemId,
		fields: { 'note+': 'stopped: session closed; resume from: the branch' }
	});
}

export async function verifyPreDueRecoveryWaits(fields: ManualFields) {
	const database = new DatabaseSync(':memory:');
	let at = fields.now - 20 * minuteMs;
	const store = new TrackerPersistenceService(database, fields.host, { now: () => at });
	const items = new TrackerItemReadRepository(database);
	const dueAt = fields.now + 120 * minuteMs;
	try {
		store.appendLocal({
			itemId: fields.itemId,
			fields: {
				title: 'Not yet due work',
				status: 'in_progress',
				kind: 'task',
				computer: fields.host,
				notes: 'A short brief',
				due: new Date(dueAt).toISOString()
			}
		});
		const launch = vi.fn(async () => ({ status: 'held' as const, reason: 'item is not due' }));
		const tick = () => {
			const rows = items.list();
			return applyTrackerSessionHealth(
				store,
				readTrackerSessionHealth(store, rows, { panes: [], now: at }),
				{ now: at, items: rows, launch },
				signal
			);
		};
		at = fields.now;
		await tick();
		at += 2 * minuteMs;
		await tick();
		at += 3 * minuteMs;
		await tick();
		expect(launch).not.toHaveBeenCalled();
		const state = JSON.parse(
			store.getMeta(`tracker_session_recovery:${fields.itemId}`) ?? '{}'
		) as { failures: string[]; retryAt: number };
		expect(state.failures ?? []).toEqual([]);
		expect(items.getStored(fields.itemId).notes_log.map(({ text }) => text)).toContainEqual(
			expect.stringContaining(`waiting until ${new Date(dueAt).toISOString()}`)
		);
		expect(items.getStored(fields.itemId).status).toBe('in_progress');
		expect(store.getMeta('watchdog_alerts')).toBeNull();
	} finally {
		database.close();
	}
}

export async function verifyDeadManualSessionRecovers(fields: ManualFields) {
	const t0 = fields.now - 120 * minuteMs;
	const fixture = manualSessionFixture(fields, {
		activityAt: t0 + 5 * minuteMs,
		due: new Date(t0 - 60 * minuteMs).toISOString()
	});
	try {
		recordStop(fixture, fields, t0 + 10 * minuteMs);
		fixture.setAt(t0 + 60 * minuteMs);
		const launch = vi.fn(async () => ({
			status: 'requested' as const,
			intent: { token: 'fixture-token', source: 'recovery' as const, target: null }
		}));
		await fixture.tick(launch);
		expect(launch).toHaveBeenCalledOnce();
		expect(fixture.items.getStored(fields.itemId).status).toBe('in_progress');
		expect(fixture.items.getStored(fields.itemId).notes_log.map(({ text }) => text)).toContainEqual(
			expect.stringContaining('Tracker requested relaunch 1/3')
		);
	} finally {
		fixture.database.close();
	}
}

export async function verifyNeverAutoLaunchHeldForManual(fields: ManualFields) {
	const t0 = fields.now - 120 * minuteMs;
	const fixture = manualSessionFixture(fields, { activityAt: t0 + 5 * minuteMs, never: true });
	try {
		recordStop(fixture, fields, t0 + 10 * minuteMs);
		fixture.setAt(t0 + 60 * minuteMs);
		expect(fixture.issues()).toContainEqual(
			expect.objectContaining({
				item_id: fields.itemId,
				kind: 'missing',
				recover: false,
				blockReason: expect.stringContaining('Never auto-launch')
			})
		);
		const launch = vi.fn(async () => ({
			status: 'requested' as const,
			intent: { token: 'fixture-token', source: 'recovery' as const, target: null }
		}));
		await fixture.tick(launch);
		expect(launch).not.toHaveBeenCalled();
	} finally {
		fixture.database.close();
	}
}

export async function verifyManualRecoveryNotice(fields: ManualFields) {
	const t0 = fields.now - 120 * minuteMs;
	const fixture = manualSessionFixture(fields, {
		activityAt: t0 + 5 * minuteMs,
		due: new Date(t0 - 60 * minuteMs).toISOString()
	});
	try {
		recordStop(fixture, fields, t0 + 10 * minuteMs);
		fixture.setAt(t0 + 60 * minuteMs);
		const launch = vi.fn(async () => ({
			status: 'held' as const,
			reason: 'fixture launch failed'
		}));
		await fixture.tick(launch);
		for (const advance of [120_000, 180_000, 300_000]) {
			fixture.setAt(fixture.store.now() + advance);
			await fixture.tick(launch);
		}
		const alerts = Object.values(
			JSON.parse(fixture.store.getMeta('watchdog_alerts') ?? '{}') as Record<
				string,
				{ kind: string; reason: string }
			>
		);
		const failed = alerts.filter(({ kind }) => kind === 'recovery-failed');
		expect(failed).toHaveLength(1);
		expect(failed[0].reason).toContain('Launch mode: manual desktop.');
		expect(failed[0].reason).toContain('Evidence:');
		expect(failed[0].reason).toContain('Next eligible check:');
		expect(fixture.items.getStored(fields.itemId).status).toBe('blocked');
		expect(fixture.items.getStored(fields.itemId).blocked_reason).toMatch(/^Tracker recovery:/);
	} finally {
		fixture.database.close();
	}
}

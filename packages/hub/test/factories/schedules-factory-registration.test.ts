import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { validateFactorySpec } from '../../../factory-runtime/src/index';
import {
	projectSchedules,
	reconcileScheduleAction,
	refreshHandledReminders
} from '../../src/lib/factories/SchedulesFactory';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const instant = '2027-01-15T09:00:00.000Z';
const nextHour = '2027-01-15T10:00:00.000Z';

const baseReminder = {
	itemId: 'rem-1',
	title: 'Check deploy notes',
	at: instant,
	updatedAt: instant,
	repeats: 'daily',
	group: 'work' as const
};

const baseJob = {
	id: 'job-1',
	title: 'Nightly sync',
	at: instant,
	agent: 'harness',
	machine: 'mbp',
	source: 'tracker' as const,
	paused: false,
	recurring: true,
	jobVersion: instant,
	scheduleText: '@daily'
};

test('SchedulesFactory design spec is valid and matches contracted steps and errors', () => {
	const spec = JSON.parse(
		readFileSync(resolve(REPO_ROOT, 'designs/factories/SchedulesFactory/factory.json'), 'utf8')
	);
	expect(validateFactorySpec(spec)).toMatchObject({ valid: true, errors: [] });
	expect(spec.name).toBe('SchedulesFactory');
	expect(spec.steps.map((s: { id: string }) => s.id)).toEqual([
		'project-schedules',
		'validate-and-emit-intent',
		'refresh-handled-reminders'
	]);
});

test('reconcileScheduleAction requires explicit time zone and now', () => {
	expect(
		reconcileScheduleAction({
			reminders: [baseReminder],
			jobs: [],
			timeZone: '',
			now: Date.parse(instant),
			action: 'done',
			targetId: baseReminder.itemId,
			occurrenceId: instant,
			idempotencyKey: 'k-1',
			receipts: []
		})
	).toEqual({ status: 'rejected', error: 'MISSING_TIME_ZONE' });

	expect(
		reconcileScheduleAction({
			reminders: [baseReminder],
			jobs: [],
			timeZone: 'Invalid/Zone',
			now: Number.NaN,
			action: 'done',
			targetId: baseReminder.itemId,
			occurrenceId: instant,
			idempotencyKey: 'k-1',
			receipts: []
		})
	).toEqual({ status: 'rejected', error: 'MISSING_TIME_ZONE' });
});

test('refreshes reminder handled elsewhere without emitting a second intent and ignores old occurrence receipts', () => {
	const handled = {
		receiptId: 'rcpt-1',
		targetKind: 'reminder' as const,
		targetId: baseReminder.itemId,
		occurrenceId: instant,
		idempotencyKey: 'other-key',
		handledElsewhere: true,
		status: 'done' as const,
		updatedAt: nextHour
	};
	const refreshed = reconcileScheduleAction({
		reminders: [baseReminder],
		jobs: [],
		timeZone: 'Europe/Lisbon',
		now: Date.parse(instant),
		action: 'done',
		targetId: baseReminder.itemId,
		occurrenceId: instant,
		idempotencyKey: 'k-2',
		receipts: [handled]
	});
	expect(refreshed.status).toBe('refreshed');
	if (refreshed.status === 'refreshed') {
		expect(refreshed.reminders[0]).toMatchObject({
			itemId: baseReminder.itemId,
			updatedAt: nextHour,
			handledElsewhere: true
		});
	}
	expect(baseReminder.updatedAt).toBe(instant);

	const staleReceipt = { ...handled, occurrenceId: '2027-01-14T09:00:00.000Z' };
	expect(refreshHandledReminders([baseReminder], [staleReceipt])[0]).toBe(baseReminder);
});

test('emits typed reminder intents and rejects stale occurrences, bad snooze times and duplicate keys', () => {
	const base = {
		reminders: [baseReminder],
		jobs: [baseJob],
		timeZone: 'Asia/Manila',
		now: Date.parse(instant),
		targetId: baseReminder.itemId,
		occurrenceId: instant,
		idempotencyKey: 'k-3',
		receipts: []
	};

	const snooze = reconcileScheduleAction({ ...base, action: 'snooze', until: nextHour });
	expect(snooze).toEqual({
		status: 'intent-emitted',
		intent: {
			kind: 'snooze',
			targetKind: 'reminder',
			targetId: baseReminder.itemId,
			occurrenceId: instant,
			timeZone: 'Asia/Manila',
			idempotencyKey: 'k-3',
			until: nextHour
		}
	});

	expect(reconcileScheduleAction({ ...base, action: 'snooze' })).toEqual({
		status: 'rejected',
		error: 'STALE_OCCURRENCE'
	});
	expect(reconcileScheduleAction({ ...base, action: 'done', occurrenceId: nextHour })).toEqual({
		status: 'rejected',
		error: 'STALE_OCCURRENCE'
	});
	expect(
		reconcileScheduleAction({
			...base,
			action: 'start-session',
			receipts: [
				{
					receiptId: 'rcpt-dup',
					targetKind: 'reminder',
					targetId: baseReminder.itemId,
					occurrenceId: instant,
					idempotencyKey: 'k-3',
					handledElsewhere: false
				}
			]
		})
	).toEqual({ status: 'rejected', error: 'DUPLICATE_OCCURRENCE' });
});

test('emits typed job intents and guards paused or stale job actions while preserving separate ids', () => {
	const projected = projectSchedules({
		now: Date.parse(instant),
		timeZone: 'Europe/Lisbon',
		scope: 'both',
		stored: [],
		live: [{ ...baseReminder, itemId: 'same-id' }],
		runs: [{ ...baseJob, id: 'same-id' }]
	});
	expect(projected.selectedRows.map((row) => row.key)).toEqual([
		'live-same-id',
		'job-tracker-same-id'
	]);

	const runNow = reconcileScheduleAction({
		reminders: [],
		jobs: [baseJob],
		timeZone: 'Europe/Lisbon',
		now: Date.parse(instant),
		action: 'run-now',
		targetId: baseJob.id,
		occurrenceId: instant,
		idempotencyKey: 'job-key-1',
		receipts: []
	});
	expect(runNow.status).toBe('intent-emitted');
	if (runNow.status === 'intent-emitted' && runNow.intent.targetKind === 'job') {
		expect(runNow.intent.command).toMatchObject({
			id: 'job-key-1',
			itemId: baseJob.id,
			kind: 'job-run',
			jobVersion: instant
		});
	}

	const pausedPause = reconcileScheduleAction({
		reminders: [],
		jobs: [{ ...baseJob, paused: true }],
		timeZone: 'Europe/Lisbon',
		now: Date.parse(instant),
		action: 'pause',
		targetId: baseJob.id,
		occurrenceId: instant,
		idempotencyKey: 'job-key-2',
		receipts: []
	});
	expect(pausedPause).toEqual({ status: 'rejected', error: 'STALE_OCCURRENCE' });
});

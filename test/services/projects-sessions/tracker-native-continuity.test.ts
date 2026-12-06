import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { watchLaunchRequests } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchLaunchRequests';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { measureWorkload } from '../../support/measureWorkload';

const itemId = 'hhjnte8c7m';
const checkOwner = 'av30fy1m3d';
const request = '5f9f39a2-8535-4e0f-a3ff-3494e339998c';
const commit = 'a'.repeat(40);
const base = 'b'.repeat(40);
const start = Date.parse('2026-11-29T00:51:31Z');
const minute = 60_000;

test('a native release wait reconciles the first stale receipt and pages for a repeated base', () =>
	measureWorkload(
		'service.projects-sessions-tracker-native-runtime',
		'watchdog-native-release-check-continuity',
		() => {
			const db = new DatabaseSync(':memory:');
			try {
				proveStaleCheck(db);
			} finally {
				db.close();
			}
		}
	));

function proveStaleCheck(db: DatabaseSync) {
	let now = start;
	const runtime = new TrackerNativeRuntimeService(db, {
		node: 'daniel-primary-mbp',
		role: 'hub',
		now: () => now
	});
	const { store } = runtime;
	const items = new TrackerItemReadRepository(db, () => now);
	const poll = () => watchLaunchRequests(store, now);
	const wake = new Date(Date.parse('2026-11-29T01:08:00Z')).toISOString();
	const note = (text: string) => store.appendLocal({ itemId, fields: { 'note+': text } });
	seedRollout(store, wake);
	poll();
	expect(items.getStored(itemId).status).toBe('blocked');
	expect(readWatchdogAlerts(store)).toEqual({});

	now = Date.parse('2026-11-29T01:07:00Z');
	note(staleResult(request));
	poll();
	expect(items.getStored(itemId).status).toBe('in_progress');
	expect(items.getStored(itemId).notes_log.at(-1)?.text).toContain(`one retry for main ${base}`);

	const second = '5f9f39a2-8535-4e0f-a3ff-3494e339998d';
	waitForCheck(store, second, wake);
	note(staleResult(second));
	poll();
	now += 6 * minute;
	poll();
	expect(items.getStored(itemId).status).toBe('blocked');
	expect(readWatchdogAlerts(store)[`${itemId}:release-continuity`]?.reason).toContain(
		'already retried'
	);
	expect(
		items.getStored(itemId).notes_log.filter(({ text }) => /watchdog release-continuity/.test(text))
	).toHaveLength(1);

	store.appendLocal({ itemId: checkOwner, fields: { title: 'Check lease owner', status: 'open' } });
	const lease = '5f9f39a2-8535-4e0f-a3ff-3494e339998e';
	waitForCheck(store, lease, wake);
	note(
		`Shared check blocked on harbor-mbp-2 for ${commit} (request ${lease}). The shared Git remote did not accept the check lease.`
	);
	poll();
	expect(
		readWatchdogAlerts(store)[`${checkOwner}:release-check-lease:${itemId}`]?.reason
	).toContain(lease);
	expect(items.getStored(itemId).status).toBe('blocked');
}

function staleResult(id: string) {
	return `Shared check blocked on harbor-mbp-2 for ${commit} (request ${id}). Against main ${base}. The exact candidate is behind main. Rebase the candidate and resubmit.`;
}

test('native rollout waits respect launch holds and page once when a wake-up is overdue', async () => {
	const db = new DatabaseSync(':memory:');
	try {
		proveHeldCheck(db);
	} finally {
		db.close();
	}
});

function proveHeldCheck(db: DatabaseSync) {
	let now = start;
	let enabled = false;
	const runtime = new TrackerNativeRuntimeService(db, {
		node: 'daniel-primary-mbp',
		role: 'hub',
		now: () => now
	});
	const { store } = runtime;
	const items = new TrackerItemReadRepository(db, () => now);
	const poll = () => watchLaunchRequests(store, now, enabled);
	const wake = new Date(now + minute).toISOString();
	seedRollout(store, wake, 1);
	const note = (candidate: string) =>
		store.appendLocal({
			itemId,
			fields: {
				'note+': `Shared check passed on harbor-mbp-2 for ${candidate} (request ${request}). Mode release.`
			}
		});
	note(base);
	poll();
	expect(items.getStored(itemId).status).toBe('blocked');
	now += 6 * minute;
	poll();
	expect(readWatchdogAlerts(store)).toEqual({});
	now += 1;
	poll();
	const alert = readWatchdogAlerts(store)[`${itemId}:release-continuity`];
	expect(alert.reason).toContain('missed its wake-up');
	poll();
	expect(readWatchdogAlerts(store)[`${itemId}:release-continuity`]?.id).toBe(alert.id);
	note(commit);
	poll();
	expect(items.getStored(itemId).status).toBe('blocked');
	enabled = true;
	poll();
	expect(items.getStored(itemId).status).toBe('blocked');
	store.appendLocal({ itemId, fields: { schedule_off: 0 } });
	poll();
	expect(items.getStored(itemId).status).toBe('in_progress');
}

function seedRollout(store: TrackerNativeRuntimeService['store'], wake: string, scheduleOff = 0) {
	store.appendLocal({
		itemId,
		fields: {
			title: 'Native release replay',
			status: 'blocked',
			kind: 'task',
			agent: 'harness',
			owner: 'Release owner',
			schedule_off: scheduleOff,
			blocked_reason: `Waiting on native release check ${request} until ${wake}`,
			'note+': `Approved native rollout ${commit}; pending: mac, mb2, iphone`
		}
	});
}

function waitForCheck(store: TrackerNativeRuntimeService['store'], receipt: string, wake: string) {
	store.appendLocal({
		itemId,
		fields: {
			status: 'blocked',
			blocked_reason: `Waiting on native release check ${receipt} until ${wake}`
		}
	});
}

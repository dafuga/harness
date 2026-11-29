import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { trackerCosRound } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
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
		async () => {
			const db = new DatabaseSync(':memory:');
			try {
				await proveStaleCheck(db);
			} finally {
				db.close();
			}
		}
	));

async function proveStaleCheck(db: DatabaseSync) {
	let now = start;
	const runtime = new TrackerNativeRuntimeService(db, {
		node: 'daniel-primary-mbp',
		role: 'hub',
		now: () => now
	});
	const store = runtime.store;
	const items = new TrackerItemReadRepository(db, () => now);
	const driver = { scan: async () => [], send: vi.fn(async () => false), nudge: async () => false };
	const watchdog = () =>
		trackerCosRound(store, driver, {
			now: () => now,
			local: () => Object.values(readWatchdogAlerts(store))
		});
	const signal = new AbortController().signal;
	const wake = new Date(Date.parse('2026-11-29T01:08:00Z')).toISOString();
	const note = (text: string) => store.appendLocal({ itemId, fields: { 'note+': text } });
	store.appendLocal({
		itemId,
		fields: {
			title: 'Native release replay',
			status: 'blocked',
			kind: 'task',
			agent: 'harness',
			owner: 'Release owner',
			blocked_reason: `Waiting on native release check ${request} until ${wake}`
		}
	});
	note(`Approved native rollout ${commit}; pending: mac, mb2, iphone`);
	await watchdog().run(signal, false);
	expect(items.getStored(itemId).status).toBe('blocked');
	expect(readWatchdogAlerts(store)).toEqual({});

	now = Date.parse('2026-11-29T01:07:00Z');
	note(staleResult(request));
	await watchdog().run(signal, false);
	expect(items.getStored(itemId).status).toBe('in_progress');
	expect(items.getStored(itemId).notes_log.at(-1)?.text).toContain(`one retry for main ${base}`);

	const second = '5f9f39a2-8535-4e0f-a3ff-3494e339998d';
	store.appendLocal({
		itemId,
		fields: {
			status: 'blocked',
			blocked_reason: `Waiting on native release check ${second} until ${wake}`
		}
	});
	note(staleResult(second));
	await watchdog().run(signal, false);
	now += 6 * minute;
	await watchdog().run(signal, false);
	expect(items.getStored(itemId).status).toBe('blocked');
	expect(readWatchdogAlerts(store)[`${itemId}:release-continuity`]?.reason).toContain(
		'already retried'
	);
	expect(
		items.getStored(itemId).notes_log.filter(({ text }) => /watchdog release-continuity/.test(text))
	).toHaveLength(1);

	store.appendLocal({ itemId: checkOwner, fields: { title: 'Check lease owner', status: 'open' } });
	const lease = '5f9f39a2-8535-4e0f-a3ff-3494e339998e';
	store.appendLocal({
		itemId,
		fields: { blocked_reason: `Waiting on native release check ${lease} until ${wake}` }
	});
	note(
		`Shared check blocked on harbor-mbp-2 for ${commit} (request ${lease}). The shared Git remote did not accept the check lease.`
	);
	await watchdog().run(signal, false);
	expect(
		readWatchdogAlerts(store)[`${checkOwner}:release-check-lease:${itemId}`]?.reason
	).toContain(lease);
	expect(items.getStored(itemId).status).toBe('blocked');
}

function staleResult(id: string) {
	return `Shared check blocked on harbor-mbp-2 for ${commit} (request ${id}). Against main ${base}. The exact candidate is behind main. Rebase the candidate and resubmit.`;
}

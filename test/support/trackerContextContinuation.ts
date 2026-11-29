import { vi } from 'vitest';
import { trackerAnswerDelivery } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerAnswerDelivery';
import { expect } from '../verificationExpect';
import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import type { TrackerItemReadRepository } from '../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { dispatchRunRows } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../src/services/agents-providers/TrackerDispatcherService';
import { trackerRecoveryLaunch } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import { recoverTrackerSession } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionRecovery';
import { fixturePolicy } from './trackerDispatcherFixture';
import { recordedHostEvent } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostRunEvents';
import { attemptKey } from '../../src/services/agents-providers/tracker-dispatcher-service/launchEligibility';

export async function proveContinuation(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	{ now, itemId, tmux, createdAt }: { now: number; itemId: string; tmux: string; createdAt: number }
) {
	const { database, node: host } = store;
	const dispatch = new TrackerDispatcherService(
		new TrackerDispatchRepository(store),
		fixturePolicy(() => now, { node: host })
	);
	const run = dispatchRunRows(database, host, itemId)[0];
	const key = attemptKey(run);
	const inventory = {
		store,
		key,
		items,
		legacySession: () => undefined,
		sessions: [
			{
				key,
				itemId,
				id: run.session_id!,
				tmux,
				startedAt: createdAt,
				state: 'lost' as const
			}
		]
	};
	const verifyAnswer = recordAnswerDuringHandoff(store, itemId, now);
	await verifyAnswer.beforeSuccessor();
	const event = recordedHostEvent(run, inventory);
	expect(event).toBeDefined();
	expect(await dispatch.record(itemId, run, event!)).toMatchObject({ status: 'recorded' });
	expect(dispatchRunRows(database, host, itemId)[0].failure_reason).toBe(
		'Managed tmux session ended for context handoff'
	);
	const request = { item: items.getStored(itemId), launch: trackerRecoveryLaunch(dispatch)!, now };
	expect(request.item.status).toBe('open');
	expect(database.prepare('SELECT state, model, effort FROM runs WHERE id > 9').all()).toEqual([
		{ state: 'queued', model: 'gpt-6.2-sol', effort: 'high' }
	]);
	expect(await dispatch.record(itemId, run, event!)).toMatchObject({ status: 'ignored' });
	await recoverTrackerSession(store, request);
	await recoverTrackerSession(store, { ...request, item: items.getStored(itemId) });
	expect(database.prepare('SELECT item_id,model,effort FROM runs WHERE id > 9').all()).toEqual([
		{ item_id: itemId, model: 'gpt-6.2-sol', effort: 'high' }
	]);
	expect(items.getStored(itemId).launch_source).toBe('recovery');
	await verifyAnswer.afterSuccessor();
}

function recordAnswerDuringHandoff(store: TrackerPersistenceService, itemId: string, now: number) {
	store.appendLocal({
		itemId,
		fields: {
			answer: 'Synthetic release instruction',
			answered_at: new Date(now).toISOString(),
			resolved: 1,
			needs_daniel: 0
		}
	});
	const deliver = vi.fn(async () => 'delivered' as const);
	const signal = new AbortController().signal;
	const watcher = (at: number) =>
		trackerAnswerDelivery(
			store,
			{ deliver, scan: async () => [], nudge: async () => false, send: async () => false },
			() => at,
			true
		);
	return {
		async beforeSuccessor() {
			await watcher(now)(signal);
			expect(deliver).not.toHaveBeenCalled();
		},
		async afterSuccessor() {
			store.database
				.prepare(
					"UPDATE runs SET state = 'running', started_at = ?, tmux = ? WHERE item_id = ? AND id > 9"
				)
				.run(now + 1000, 'auto-release-successor', itemId);
			await watcher(now + 15_000)(signal);
			await watcher(now + 30_000)(signal);
			expect(deliver).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({ session: 'auto-release-successor' }),
				signal
			);
		}
	};
}

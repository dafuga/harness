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
import { trackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { persistDispatchRun } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
import type { HandoffRunFixture } from './trackerContextContinuation.types';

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
	const event = recordedHostEvent(run, inventory);
	expect(event).toBeDefined();
	expect(await dispatch.record(itemId, run, event!)).toMatchObject({ status: 'recorded' });
	expect(dispatchRunRows(database, host, itemId)[0].failure_reason).toBe(
		'Managed tmux session ended for context handoff'
	);
	const request = { item: items.getStored(itemId), launch: trackerRecoveryLaunch(dispatch)!, now };
	expect(request.item.status).toBe('in_progress');
	await recoverTrackerSession(store, request);
	await recoverTrackerSession(store, { ...request, item: items.getStored(itemId) });
	expect(database.prepare('SELECT item_id,model,effort FROM runs WHERE id > 9').all()).toEqual([
		{ item_id: itemId, model: run.model, effort: run.effort }
	]);
	expect(items.getStored(itemId).launch_source).toBe('recovery');
}

/** The item a handoff continues: in progress, held by an open question until the test clears it. */
export function seedHandoffItem(store: TrackerPersistenceService, itemId: string, model: string) {
	store.appendLocal({
		itemId,
		fields: {
			status: 'in_progress',
			computer: store.node,
			model,
			title: 'Handoff item',
			kind: 'task',
			schedule_off: true,
			needs_daniel: 1,
			question: 'Please review the proposed wording when convenient.'
		}
	});
}

/** The running managed attempt (#9) whose pane writes the handoff note. */
export function seedHandoffRun(
	store: TrackerPersistenceService,
	{ itemId, tmux, createdAt, cli, model, effort }: HandoffRunFixture
) {
	const attempt = 'a'.repeat(64);
	store.database.exec(trackerRunSchema);
	persistDispatchRun(
		store,
		{
			node: store.node,
			id: 9,
			item_id: itemId,
			auto_token: 'fixture-auto',
			launch_source: 'manual',
			attempt: 1,
			escalated_from: null,
			rung: 'manual',
			cli,
			model,
			effort,
			pinned: false,
			kind: 'task',
			project: null,
			reason: null,
			state: 'running',
			outcome: null,
			failure_reason: null,
			queued_at: createdAt,
			started_at: createdAt,
			ended_at: null,
			eta_at: null,
			session_id: attempt,
			tmux,
			revision: 0
		},
		store.node
	);
	return attempt;
}

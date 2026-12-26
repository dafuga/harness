import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { previewDueLaunch } from '../../../src/services/agents-providers/tracker-dispatcher-service/launchIntent';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { eligibleParent } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallRetroEligibility';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { preflightTrackerCapabilities } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWorkerCapabilities';
import { fixturePolicy, primary, sampleId } from '../../support/trackerDispatcherFixture';

const now = () => Date.parse('2026-12-22T15:09:55Z');
const feature =
	'Move "View project materials" to Takeoff & User tabs with granular access permissions';
const notes =
	'Read https://github.com/dafuga/buildflexity/issues/2963 for the issue details.\nAuthor: @AndriyParik\nLabels: (none)';
const artifact = JSON.stringify({
	links: [
		{
			label: 'Prototype',
			url: 'https://github.com/dafuga/buildflexity/tree/' + 'a'.repeat(40) + '/designs/materials'
		}
	]
});
const approval = {
	planning_artifact_design: artifact,
	question:
		'Review the design (' + createHash('sha256').update(artifact).digest('hex').slice(0, 12) + ')?',
	answer: 'Approve',
	answered_by: 'Daniel via Hub',
	answered_at: new Date(now()).toISOString(),
	resolved: 1
};
const ember = { id: 'ember', cli: 'muse', model: 'muse-ember-1.1' } as const;
const opus = { id: 'opus', cli: 'claude', model: 'claude-opus-5-5' } as const;

function schedulerFixture(title: string, source = notes) {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const store = new TrackerPersistenceService(db, primary, { now });
	const change = (fields: Record<string, unknown>) =>
		store.appendLocal({ itemId: sampleId, fields });
	change({
		title,
		notes: source,
		status: 'open',
		kind: 'task',
		project: 'buildflexity',
		priority: 'urgent',
		due: new Date(now()).toISOString()
	});
	const due = { enabled: true, paused: false };
	const repo = new TrackerDispatchRepository(store, { due: () => due });
	const policy = fixturePolicy(now, {
		hub: true,
		pickModel: (item) =>
			item.model === 'unknown'
				? { error: 'unknown model' }
				: {
						rung: item.model === 'opus' || (!item.model && item.sensitive) ? opus : ember,
						kind: 'coding',
						reason: 'policy'
					},
		preflightCapabilities: (item, target) =>
			preflightTrackerCapabilities(item, target, {
				providerCapabilities: { claude: ['local-resource-admission', 'process-inspection'] }
			})
	});
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: { key, id: run.item_id, state: 'live', startedAt: now() }
	}));
	const dispatcher = new TrackerDispatcherService(repo, policy);
	const scheduler = new TrackerDispatchSchedulerService(repo, dispatcher, {
		policy,
		scheduleDue: true,
		runner: { start, observe: async () => undefined }
	});
	const tick = () => scheduler.tick(new AbortController().signal);
	const snapshot = () => repo.readSnapshot(sampleId);
	const alerts = () => Object.values(readWatchdogAlerts(store));
	const preview = () => previewDueLaunch(snapshot(), policy, now());
	function retro(reason: string) {
		const item = new TrackerItemReadRepository(db, now).getStored(sampleId);
		return eligibleParent(store, item, { kind: 'blocked', identity: 'hold', reason });
	}
	return { change, tick, alerts, snapshot, start, preview, retro, due, dispatcher };
}

test('urgent inferred #2963 needs prototype approval and a policy-eligible worker even at build', async () => {
	const env = schedulerFixture(feature);
	expect(env.preview().reason).toMatch(/prototype.only/i);
	await env.tick();
	await env.tick();
	expect(env.start).not.toHaveBeenCalled();
	expect(env.snapshot().runs).toHaveLength(0);
	expect(env.alerts()).toHaveLength(1);
	expect(env.alerts()[0].reason).toMatch(/prototype.only/i);
	expect(env.retro(env.snapshot().item!.blockedReason!)).toBe(false);
	env.change({
		status: 'open',
		planning_promotion_build: JSON.stringify({ by: 'Daniel', at: new Date(now()).toISOString() })
	});
	await env.tick();
	expect(env.alerts()).toHaveLength(1);
	expect(env.start).not.toHaveBeenCalled();
	env.change({ ...approval, status: 'open', model: 'ember' });
	await env.tick();
	expect(env.snapshot().item?.blockedReason).toMatch(/model/i);
	expect(env.start).not.toHaveBeenCalled();
	env.change({ status: 'open', model: 'opus' });
	await env.tick();
	await env.tick();
	expect(env.start).toHaveBeenCalledTimes(1);
	expect(env.snapshot().runs[0].model).toBe(opus.model);
});

test.each([
	['unclassified', 'Materials', {}],
	['own session', 'Fix lengths', { notes: notes.replace('AndriyParik', 'dafuga') }],
	['financial', 'Fix payment totals', { model: 'ember' }],
	['no model', 'Fix lengths', { model: 'unknown' }],
	[
		'stale review',
		feature,
		{ ...approval, planning_artifact_design: artifact.replace('materials', 'other'), model: 'opus' }
	],
	['untrusted approval', feature, { ...approval, answered_by: 'worker', model: 'opus' }]
] as const)('triages %s once', async (_case, title, fields) => {
	const env = schedulerFixture(title);
	env.change({ ...fields, priority: 'urgent' });
	await env.tick();
	await env.tick();
	expect(env.start).not.toHaveBeenCalled();
	expect(env.alerts()).toHaveLength(1);
});

test('ordinary fixes remain eligible, while a changed queued issue is checked again', async () => {
	const env = schedulerFixture('Fix broken totals');
	await env.tick();
	expect(env.start).toHaveBeenCalledTimes(1);
	const queued = schedulerFixture('Fix broken totals');
	await queued.dispatcher.request(sampleId, { source: 'due', token: 'before-change' });
	queued.change({ title: feature });
	await queued.tick();
	expect(queued.start).not.toHaveBeenCalled();
	expect(queued.alerts()).toHaveLength(1);
});

test('5292 needs both worker permissions and released feedback before one handoff', async () => {
	const env = schedulerFixture(
		'Verify host checks',
		'Requires local resource admission and process inspection'
	);
	await env.tick();
	await env.tick();
	expect(env.start).not.toHaveBeenCalled();
	expect(env.alerts()).toHaveLength(1);
	expect(env.alerts()[0].reason).toContain('process-inspection');
	env.change({ model: 'opus', status: 'open', needs_daniel: 1, question: 'Proceed?' });
	await env.tick();
	expect(env.start).not.toHaveBeenCalled();
	env.change({ resolved: 1, needs_daniel: 0 });
	await env.tick();
	await env.tick();
	expect(env.start).toHaveBeenCalledTimes(1);
});

test('paused retro follow-ups and operator stops remain quiet', async () => {
	const env = schedulerFixture('Retro: fix lengths', 'Review the parent');
	env.due.paused = true;
	await env.tick();
	env.change({
		title: 'Fix stopped item',
		schedule_off: 1,
		schedule_hold_reason: 'Run stopped by operator'
	});
	env.due.paused = false;
	await env.tick();
	expect(env.start).not.toHaveBeenCalled();
	expect(env.retro('stopped by operator')).toBe(false);
});

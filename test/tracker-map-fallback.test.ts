import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from './verificationExpect';
import { withTempDir } from './support/temporary';
import { trackerLaunchPlacement } from '../src/services/projects-sessions/tracker-machine-service/trackerLaunchPlacement';
import {
	exchangeFleetReport,
	fleet,
	fleetReport,
	hubNode,
	peerNode
} from './support/trackerFleetFixture';
import { TrackerDispatchRepository } from '../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../src/services/agents-providers/TrackerDispatcherService';
import { TrackerPersistenceService } from '../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHostModelPolicy } from '../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import {
	fixturePolicy,
	liveEvidence,
	primary,
	recorded,
	sampleId,
	sampleToken,
	started
} from './support/trackerDispatcherFixture';

test.each(['billing', 'quota', 'startup', 'blocked', 'admission'] as const)(
	'dispatches bounded independent fallbacks after Ember %s',
	(failure) =>
		withTempDir('tracker-map-fallback-', async (root) => {
			const { dispatcher, repo, store, policy } = mapDispatch(root);
			if (failure === 'admission')
				policy.admit = (_item, _intent, rung) =>
					rung?.cli === 'muse' ? 'Muse budget reading is unavailable or stale on this host' : null;
			await dispatcher.request(sampleId, { source: 'manual', token: sampleToken });
			const first = await dispatcher.claim(sampleId, sampleToken);
			const failed = recorded(
				failure === 'admission'
					? first
					: await failEmber(dispatcher, store, started(first), failure)
			);
			expect(failed.retry).toMatchObject({ model: 'gpt-6.2-sol', effort: 'medium', attempt: 2 });
			expect(failed.retry?.reason).toMatch(/^fallback:/);
			expect(failed.run.failure_reason).toMatch(
				failure === 'billing' || failure === 'quota'
					? /HTTP 402/
					: /failed to start|worker blocked|budget reading/
			);
			const next = started(await dispatcher.prepare(sampleId, failed.retry!));
			expect(next.selection).toMatchObject({ provider: 'codex', model: 'gpt-6.2-sol' });
			const sol = recorded(
				await dispatcher.record(sampleId, next.run, {
					type: 'session',
					session: liveEvidence(next)
				})
			).run;
			const decision = recorded(
				await dispatcher.record(sampleId, sol, {
					type: 'monitor',
					session: 'exited',
					exitCode: 1,
					diagnostic: failure === 'quota' ? 'HTTP 429 quota exceeded' : 'ordinary failure'
				})
			);
			if (failure !== 'quota') {
				expect(decision.retry).toBeUndefined();
				expect(repo.readSnapshot(sampleId).item).toMatchObject({ status: 'blocked' });
				return;
			}
			expect(decision.retry).toMatchObject({
				cli: 'gemini',
				model: 'antigravity-claude-sonnet-5-5',
				attempt: 3
			});
			const sonnet = started(await dispatcher.prepare(sampleId, decision.retry!));
			expect(sonnet.selection).toMatchObject({
				provider: 'gemini',
				model: 'antigravity-claude-sonnet-5-5'
			});
		})
);

function mapDispatch(root: string) {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const now = () => 1780000000000;
	const file = join(root, 'model-status.md');
	writeFileSync(
		file,
		'## EMBER DOES EVERYTHING NOT SUPER HARD; DEPLOYS = OPUS ONLY (CURRENT)\n- Map escape keywords: security\n'
	);
	const store = new TrackerPersistenceService(db, primary, { now });
	const repo = new TrackerDispatchRepository(store);
	const config = {} as Parameters<typeof trackerHostModelPolicy>[1];
	const models = trackerHostModelPolicy(store, config, {
		now,
		ladderConfig: { autolaunch: { modelStatusFile: file } }
	});
	const policy = fixturePolicy(now, { ...models, recoverDroppedSessions: true });
	const dispatcher = new TrackerDispatcherService(repo, policy);
	store.appendLocal({
		itemId: sampleId,
		fields: { title: 'harness#1503: Audit the diff table', kind: 'task', status: 'open' }
	});
	return { dispatcher, store, repo, policy };
}

async function failEmber(
	dispatcher: TrackerDispatcherService,
	store: TrackerPersistenceService,
	start: ReturnType<typeof started>,
	failure: 'billing' | 'quota' | 'startup' | 'blocked'
) {
	const { run } = start;
	if (failure === 'startup')
		return dispatcher.record(sampleId, run, {
			type: 'startup-failed',
			reason: 'Muse failed to start'
		});
	const first = recorded(
		await dispatcher.record(sampleId, run, {
			type: 'session',
			session: liveEvidence(start)
		})
	).run;
	if (failure === 'blocked') {
		store.appendLocal({
			itemId: sampleId,
			fields: { status: 'blocked', blocked_reason: 'worker blocked' }
		});
		expect(
			await dispatcher.record(sampleId, first, { type: 'monitor', session: 'live' })
		).toMatchObject({ status: 'held' });
	}
	return dispatcher.record(sampleId, first, {
		type: 'monitor',
		session: 'exited',
		exitCode: 1,
		diagnostic: failure === 'blocked' ? undefined : 'HTTP 402 billing_error'
	});
}

test('auto placement prefers a Muse-ready Mac and can still dispatch a map fallback', async () => {
	const nodes = fleet();
	onTestFinished(() => nodes.close());
	await nodes.tick();
	const primary = withMuseCapacity(fleetReport(nodes, hubNode, ['harness'], 1), true);
	const peer = withMuseCapacity(fleetReport(nodes, peerNode, ['harness'], 19), false);
	await exchangeFleetReport(nodes, primary);
	await exchangeFleetReport(nodes, peer);
	const view = {
		machines: nodes.hub.machines,
		now: () => nodes.clock.at,
		samples: () => [primary, peer],
		taskTable: () => ({ defaultEmber: true as const, mapEmberEscapes: ['security'] })
	};
	const job = {
		title: 'Update the fixtures',
		submittedTitle: 'dafuga/harness #1503: Update the fixtures',
		agent: 'harness'
	};
	expect(trackerLaunchPlacement(job, view)?.node).toBe(hubNode);
	expect(trackerLaunchPlacement(job, { ...view, samples: () => [peer] })?.node).toBe(peerNode);
});

function withMuseCapacity(report: ReturnType<typeof fleetReport>, museReady: boolean) {
	return {
		...report,
		runner: { ...report.runner, capacity: { ...report.runner.capacity, museReady } }
	};
}

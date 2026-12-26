import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { expect } from '../verificationExpect';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerRunReadRepository } from '../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerDispatcherService } from '../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import type { TrackerDispatchRunner } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { pickTrackerModel } from '../../src/utils/agents-providers/pickTrackerModel';
import { fixturePolicy, primary, started } from './trackerDispatcherFixture';

const now = () => Date.parse('2026-12-26T04:13:20Z');
const itemId = '8z3n766ap2';
const signal = new AbortController().signal;
const target = 'dcnuc3';

function host(node: string) {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, node, { now });
	const repo = new TrackerDispatchRepository(store);
	const policy = fixturePolicy(now, {
		node,
		pickModel: (item) => pickTrackerModel(item, { now: now() })
	});
	const dispatcher = new TrackerDispatcherService(repo, policy);
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ key }) => ({
		type: 'session',
		session: { key, id: 'successor', state: 'live', startedAt: now() }
	}));
	const scheduler = new TrackerDispatchSchedulerService(repo, dispatcher, {
		policy,
		runner: { start, observe: async () => undefined }
	});
	store.appendLocal({
		itemId,
		fields: {
			title: 'Context handoff',
			status: 'open',
			kind: 'task',
			model: 'gemini-4-neon:medium'
		}
	});
	store.appendLocal({
		itemId: 'retro',
		fields: {
			title: 'Retro',
			status: 'in_progress',
			parent: itemId.slice(0, 6),
			owner: 'Chief of Staff'
		}
	});
	return {
		database,
		store,
		repo,
		dispatcher,
		start,
		scheduler,
		runs: new TrackerRunReadRepository(database, node)
	};
}

async function reassign(mac: ReturnType<typeof host>, nuc: ReturnType<typeof host>) {
	mac.database
		.exec(`INSERT INTO runs(id,item_id,auto_token,rung,cli,model,state,queued_at,started_at,ended_at,outcome)
		VALUES(5307,'8z3n766ap2','prior','neon','gemini','gemini-4-neon','finished',1,2,3,'abandoned')`);
	mac.database.exec("UPDATE sqlite_sequence SET seq=5313 WHERE name='runs'");
	await mac.dispatcher.request(itemId, { source: 'manual', token: 'old' });
	const first = started(await mac.dispatcher.claim(itemId, 'old'));
	await mac.dispatcher.record(itemId, first.run, { type: 'startup-failed', reason: 'fixture' });
	expect(mac.repo.managedRuns()).toMatchObject([{ id: 5315, state: 'queued' }]);
	mac.database
		.prepare(
			`INSERT INTO runs(id,item_id,auto_token,rung,cli,model,state,queued_at,started_at)
		VALUES(5316,'retro','review','sol','codex','sol','running',?,?)`
		)
		.run(now(), now());
	for (const { store } of [mac, nuc]) {
		store.appendLocal({
			itemId,
			fields: {
				auto: 'replacement',
				computer: target,
				launch_target: target,
				'note+': 'auto-launch requested on dcnuc3'
			}
		});
	}
}

export async function proveQueuedHandoff() {
	await proveBusyHandoff();
	const mac = host(primary);
	const nuc = host(target);
	const sync = () => nuc.runs.importRemote(primary, mac.runs.exportLocal());
	try {
		await reassign(mac, nuc);
		sync();
		await nuc.scheduler.tick(signal);
		expect(nuc.start).not.toHaveBeenCalled();
		await mac.scheduler.tick(signal);
		expect(mac.start).not.toHaveBeenCalled();
		expect(mac.repo.readSnapshot(itemId).runs.at(-1)).toMatchObject({
			id: 5315,
			state: 'finished',
			failure_reason: 'launch cancelled before startup'
		});
		sync();
		await nuc.scheduler.tick(signal);
		expect(nuc.start).not.toHaveBeenCalled();
		expect(nuc.scheduler.runnerStatus().waiting[itemId]).toContain('#5316');
		expect(nuc.scheduler.runnerStatus().waiting[itemId]).toContain('Chief of Staff');
		mac.database.prepare("UPDATE runs SET state='finished', ended_at=? WHERE id=5316").run(now());
		sync();
		await nuc.scheduler.tick(signal);
		expect(nuc.scheduler.runnerStatus().waiting_tokens[itemId]).toBeUndefined();
		await nuc.scheduler.tick(signal);
		expect(nuc.start).toHaveBeenCalledTimes(1);
		expect(nuc.start.mock.calls[0][0].run).toMatchObject({
			node: target,
			auto_token: 'replacement',
			model: 'gemini-4-neon',
			effort: 'medium'
		});
	} finally {
		mac.database.close();
		nuc.database.close();
	}
}

async function proveBusyHandoff() {
	const mac = host(primary);
	const nuc = host(target);
	try {
		await reassign(mac, nuc);
		mac.store.appendLocal({
			itemId: 'competing',
			fields: {
				title: 'Competing manual launch',
				status: 'open',
				kind: 'task',
				auto: 'competing',
				computer: primary,
				'note+': 'auto-launch requested on daniel-primary-mbp'
			}
		});
		await mac.scheduler.tick(signal);
		expect(mac.start.mock.calls.map(([{ run }]) => run.item_id)).toEqual(['competing']);
		expect(mac.repo.readSnapshot(itemId).runs.at(-1)).toMatchObject({
			id: 5315,
			state: 'finished',
			startup_phase: 'cancelled'
		});
		mac.database.prepare("UPDATE runs SET state='finished', ended_at=? WHERE id=5316").run(now());
		nuc.runs.importRemote(primary, mac.runs.exportLocal());
		nuc.store.appendLocal({ itemId, fields: { needs_daniel: 1, question: 'Approve handoff?' } });
		await nuc.scheduler.tick(signal);
		expect(nuc.start).not.toHaveBeenCalled();
		expect(nuc.scheduler.status(0).stuck).toContainEqual(
			expect.objectContaining({
				id: itemId,
				reason: 'waiting on Daniel (flagged)'
			})
		);
		nuc.store.appendLocal({ itemId, fields: { needs_daniel: 0, question: null } });
		await Promise.all([nuc.scheduler.tick(signal), nuc.scheduler.tick(signal)]);
		expect(nuc.start).toHaveBeenCalledTimes(1);
		expect(nuc.start.mock.calls[0][0].run.auto_token).toBe('replacement');
	} finally {
		mac.database.close();
		nuc.database.close();
	}
}

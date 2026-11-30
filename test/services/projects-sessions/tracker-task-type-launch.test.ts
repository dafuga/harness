import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import {
	ensureTrackerRunSchema,
	trackerRunSchema
} from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { recoveryRung } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerRecoveryHistory';
import { quotaNode } from '../../support/trackerQuotaPauseFixture';
import {
	create,
	fail,
	latestRun,
	launch,
	prefer,
	start,
	withHost
} from '../../support/trackerTaskTypeHost';

test('add and update --kind set the task type that show and list report', () =>
	withHost(async (host) => {
		const id = await create(host, 'Add the synthetic export view', { kind: 'coordinator' });
		const read = async () => (await host.api('GET', `/items/${id}`)).body;
		expect(await read()).toMatchObject({
			kind: 'task',
			task_type: 'coordinator',
			task_type_inferred: false
		});
		const listed = await host.api('GET', '/items?kind=coordinator');
		expect(listed.body.map((item: { id: string }) => item.id)).toEqual([id]);
		await host.api('PATCH', `/items/${id}`, { kind: 'auto' });
		expect(await read()).toMatchObject({ task_type: 'default', task_type_inferred: true });
		expect((await host.api('GET', '/items?kind=coordinator')).body).toEqual([]);
		expect((await host.api('PATCH', `/items/${id}`, { task_type: 'poetry' })).status).toBe(400);
	}));

test('tracker launch --model starts exactly that model under the Claude preference', () =>
	withHost(async (host) => {
		await host.api('POST', '/autolaunch/prefer', prefer);
		for (const [model, effort] of [
			['gpt-6.1-terra', 'medium'],
			['gpt-6.2-sol', 'high']
		]) {
			const id = await create(host, `Add the synthetic ${model} export view`);
			await launch(host, id, { model: `${model}:${effort}` });
			expect(latestRun(host, id)).toMatchObject({ cli: 'codex', model, effort });
			expect(latestRun(host, id).reason).toContain('explicit --model wins');
		}
		for (const kind of ['module-job', 'contract']) {
			const job = await create(host, 'Synthetic restricted job', { kind });
			const wrong = await host.api('POST', `/items/${job}/launch`, {
				model: 'gpt-6.2-sol:medium',
				computer: quotaNode
			});
			expect.soft(wrong.status).toBe(409);
		}
		const id = await create(host, 'Add a synthetic export');
		const request = { model: 'gemini-4-neon:high', computer: quotaNode };
		const refused = await host.api('POST', `/items/${id}/launch`, request);
		expect(refused.status).toBe(409);
		expect(JSON.stringify(refused.body)).toContain('requires Daniel');
		expect((await host.api('GET', `/items/${id}`)).body.auto).toBeFalsy();
		await host.api('POST', `/items/${id}/answer`, {
			answer: 'Approve Neon high',
			by: 'Daniel'
		});
		const approved = await host.api('POST', `/items/${id}/launch`, request);
		expect(approved.status).toBe(200);
		expect((await host.api('GET', `/items/${id}/pick`)).body).toMatchObject({
			model: 'gemini-4-neon',
			effort: 'high'
		});
	}));

test(
	'each launch records its task type and chosen rung',
	() =>
		withHost(async (host) => {
			await host.api('POST', '/autolaunch/prefer', prefer);
			for (const [title, type, rung, effort, explicit] of [
				['Coordinate the synthetic push', 'coordinator', 'opus', 'high'],
				['Design mockups for the synthetic view', 'design', 'fable', 'high'],
				['Add the synthetic export view', 'default', 'sonnet', 'medium'],
				['Harness module job: examples for the synthetic export', 'module-job', 'haiku', 'medium'],
				['Write the synthetic module contract', 'contract', 'sonnet', 'medium'],
				['Repair the synthetic module contract', 'contract', 'sonnet', 'medium'],
				['Review the synthetic module contract', 'contract', 'sonnet', 'medium'],
				['Spot-check the synthetic module contract', 'contract-sample', 'opus', 'high', true]
			] as const) {
				const id = await create(host, title, explicit ? { kind: type } : {});
				await launch(host, id);
				expect(latestRun(host, id), title).toMatchObject({ task_type: type, rung, effort });
			}
			const history = new TrackerRunReadRepository(host.database, quotaNode);
			expect(history.exportLocal().map((run) => run.task_type)).toContain('coordinator');
		}),
	15_000
);

test('after Opus fails twice the next launch goes to Fable', () =>
	withHost(async (host) => {
		await host.api('POST', '/autolaunch/prefer', prefer);
		const id = await create(host, 'Coordinate the synthetic push');
		await launch(host, id);
		await fail(host, id);
		await host.tick();
		expect(latestRun(host, id)).toMatchObject({ rung: 'opus', state: 'running' });
		await fail(host, id);
		// Chief of Staff answers the give-up question, then launches again.
		const resolved = await host.api('POST', `/items/${id}/resolve`, {}, 'Chief of Staff');
		expect(resolved.status).toBe(200);
		await host.api('POST', `/items/${id}/unblock`, {});
		host.clock.now += 60_000;
		await launch(host, id);
		expect(latestRun(host, id)).toMatchObject({ model: 'claude-fable-5-2', effort: 'high' });
		expect(latestRun(host, id).reason).toContain('hard escalation');
	}));

test('a model-quality incident note on Opus sends the next launch to Fable', () =>
	withHost(async (host) => {
		const id = await create(host, 'Coordinate the synthetic push');
		await host.api('POST', `/items/${id}/note`, {
			text: 'model-quality incident: claude-opus-5-5 skipped a required check'
		});
		expect((await host.api('GET', `/items/${id}/pick`)).body).toMatchObject({
			model: 'claude-fable-5-2',
			task_type: 'coordinator'
		});
		await launch(host, id);
		expect(latestRun(host, id).model).toBe('claude-fable-5-2');
	}));

const killed = 'session exited without tracker done (exit 137)';

test('a crash keeps its model once, climbs after a failed restart, and a handoff keeps it', () =>
	withHost(async (host) => {
		await host.api('POST', '/autolaunch/prefer', prefer);
		const id = await create(host, 'Add the synthetic export view');
		await launch(host, id);
		const runs = new TrackerRunReadRepository(host.database, quotaNode);
		const items = new TrackerItemReadRepository(host.database, () => host.clock.now);
		const lost = {
			...runs.list({ itemId: id })[0],
			state: 'finished' as const,
			outcome: 'abandoned' as const,
			failure_reason: 'Managed tmux session disappeared',
			ended_at: start + 600_000
		};
		const item = items.getStored(id);
		const sameRung = { model: 'claude-sonnet-5-5', effort: 'medium' };
		for (const crash of [lost, { ...lost, outcome: 'failed' as const, failure_reason: killed }]) {
			expect(recoveryRung(crash, item, quotaNode, true)).toMatchObject(sameRung);
			expect(recoveryRung(crash, item, quotaNode, true)).not.toHaveProperty('climbFrom');
		}
		expect(recoveryRung(lost, item, quotaNode)).toMatchObject({
			...sameRung,
			climbFrom: { effort: 'medium' }
		});
		const note = {
			node: quotaNode,
			at: new Date(start + 300_000).toISOString(),
			text: 'stopped: watchdog context handoff; resume from: synthetic worktree and next step'
		};
		const handedOff = { ...item, notes_log: [...item.notes_log, note] };
		expect(recoveryRung(lost, handedOff, quotaNode)).not.toHaveProperty('climbFrom');

		await fail(host, id);
		const rung = recoveryRung(lost, items.getStored(id), quotaNode)!;
		await host.api('POST', `/items/${id}/unlaunch`, {});
		host.runtime.store.appendLocal({ itemId: id, fields: { status: 'in_progress', auto: null } });
		await host.runtime.dispatch!.request(id, {
			source: 'recovery',
			token: 'relaunch-token',
			expectedAuto: null,
			rung
		});
		expect(latestRun(host, id)).toMatchObject({
			model: 'claude-sonnet-5-5',
			effort: 'high',
			task_type: 'default'
		});
	}));

test('older run tables gain the task type and an older peer cannot erase it', () => {
	const database = new DatabaseSync(':memory:');
	try {
		database.exec(trackerRunSchema.replaceAll(/,? task_type TEXT/g, ''));
		ensureTrackerRunSchema(database);
		ensureTrackerRunSchema(database);
		const runs = new TrackerRunReadRepository(database, 'alpha');
		const row = { id: 1, item_id: 'synthetic', state: 'finished', rung: 'sonnet', cli: 'claude' };
		const full = { ...row, attempt: 1, model: 'claude-sonnet-5-5', queued_at: 1, pinned: 0 };
		runs.importRemote('beta', [{ ...full, task_type: 'simple' }]);
		runs.importRemote('beta', [full]);
		expect(runs.list({ itemId: 'synthetic' })[0]).toMatchObject({ task_type: 'simple' });
	} finally {
		database.close();
	}
});

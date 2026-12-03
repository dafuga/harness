import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import {
	ensureTrackerRunSchema,
	trackerRunSchema
} from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { recoveryRung } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerRecoveryHistory';
import { call, exchangeFleetReport, fleet, fleetReport, hubNode, peerNode } from '../../support/trackerFleetFixture';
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
		await verifyRelatedLaunchAdmission(host);
	}));

async function verifyRelatedLaunchAdmission(host: Parameters<Parameters<typeof withHost>[0]>[0]) {
	const parent = await create(host, 'Check synthetic parent duplicate protection');
	const child = await create(host, 'Check synthetic child duplicate protection', { parent });
	const request = (id: string, force = false) =>
		host.api('POST', `/items/${id}/launch`, { computer: quotaNode, force });
	expect((await request(child)).status).toBe(200);
	const pending = await request(parent);
	expect.soft(pending.status).toBe(409);
	expect.soft(pending.body.error).toContain(child);
	expect((await host.api('POST', `/items/${child}/unlaunch`, {})).body).toMatchObject({
		auto: null
	});
	await launch(host, parent);
	const running = await request(child);
	expect.soft(running.status).toBe(409);
	expect.soft(running.body.error).toContain(parent);
	host.runtime.store.appendLocal({
		itemId: child,
		fields: { auto: 'replicated-child-request', launch_target: quotaNode, launch_source: 'manual' }
	});
	await host.tick();
	expect.soft(latestRun(host, child)).toBeUndefined();
	const forced = await request(child, true);
	expect(forced.status).toBe(200);
	expect.soft(forced.body.auto).toContain('#force-');
}

test('each launch records its task type and chosen rung', () =>
	withHost(async (host) => {
		await host.api('POST', '/autolaunch/prefer', prefer);
		for (const [title, type, rung, effort] of [
			['Coordinate the synthetic push', 'coordinator', 'opus', 'high'],
			['Design mockups for the synthetic view', 'design', 'fable', 'high'],
			['Add the synthetic export view', 'default', 'sonnet', 'medium']
		]) {
			const id = await create(host, title);
			await launch(host, id);
			expect(latestRun(host, id), title).toMatchObject({ task_type: type, rung, effort });
		}
		const history = new TrackerRunReadRepository(host.database, quotaNode);
		expect(history.exportLocal().map((run) => run.task_type)).toContain('coordinator');
	}));

test('projectless research uses an available general workspace while desktop work uses the Mac', async () => {
	const nodes = fleet({
		planLaunch: (fields) => ({
			...fields,
			computer: fields.computer ?? hubNode,
			launch_target: fields.computer ?? hubNode
		})
	});
	try {
		await nodes.tick();
		const available = fleetReport(nodes, peerNode, []);
		// The peer has no project checkout, but its launcher has an isolated workspace.
		const capacity = { ...available.runner.capacity, generalWorkspace: true };
		await exchangeFleetReport(nodes, {
			...available,
			runner: { ...available.runner, capacity }
		});
		const place = async (title: string, type: string) => {
			const added = await call(nodes.hub, ['add', title]);
			const { id } = added.data;
			expect((await call(nodes.hub, ['start', id, '--type', type])).status).toBe(200);
			return (await call(nodes.hub, ['update', id, '--auto', '--computer', 'auto'])).data;
		};
		expect(await place('Open Chrome to summarize the synthetic web page', 'research')).toMatchObject({
			computer: peerNode,
			project: null,
			repo: null
		});
		expect(await place('Check the synthetic workspace', 'computer-use')).toMatchObject({
			computer: hubNode
		});
	} finally {
		nodes.close();
	}
});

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

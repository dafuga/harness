import { expect, test, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { fixture, noon } from './support/jobWorker';

import { trackerAgentControl } from '../../../src/services/projects-sessions/tracker-node-service/trackerAgentControl';
import { createSpokeJournal } from '../../../test/services/projects-sessions/tracker-spoke-sync/trackerSpokeFixture';

const poll = { nonce: crypto.randomUUID() };
const identity = { itemId: 'sample', startedAt: 1 };
const root = '/sync/agent-controls/';
const run = { id: 9, item_id: 'sample', project: 'Hub', state: 'running', started_at: 1 };
const target = { project: run.project, host: 'primary', run: run.id };
const command = { ...target, requestId: 'one', position: 0, action: 'pause' };

test('signed controls wait for the current host, reject changed requests and replay receipts', async () => {
	const { mf, call, enable } = await fixture();
	try {
		expect((await call(root + 'reserve', command)).status).toBe(503);
		await enable('starts');
		expect((await call('/sync/machine', { runs: [run] })).status).toBe(200);
		expect((await call(root + 'reserve', { ...command, actor: 'other' })).status).toBe(400);
		expect((await call(root + 'reserve', command)).status).toBe(202);
		expect((await call(root + 'reserve', { ...command, action: 'resume' })).status).toBe(409);
		const receipt = { ...command, actor: 'owner', status: 'pending' };
		expect(await (await call(root + 'poll', poll)).json()).toMatchObject({
			commands: [{ ...receipt, ...identity }]
		});
		const applied = { ...receipt, status: 'applied' };
		const result = { ...applied, ...identity };
		for (const bad of [applied, { ...result, startedAt: 2 }, { ...result, itemId: 'new' }])
			expect((await call(root + 'result', bad)).status).toBe(409);
		expect((await call(root + 'result', { ...result, host: 'other' })).status).toBe(409);
		expect(await (await call(root + 'result', result)).json()).toEqual({ accepted: true });
		expect(await (await call(root + 'reserve', command)).json()).toEqual(applied);
		expect(await (await call(root + 'state', target)).json()).toEqual({
			position: 1,
			paused: true,
			pending: false
		});
		expect(
			(
				await call(root + 'reserve', {
					...command,
					action: 'resume',
					requestId: 'two',
					position: 1
				})
			).status
		).toBe(202);
		await call('/sync/machine', { runs: [{ ...run, state: 'finished', ended_at: 2 }] });
		expect(await (await call(root + 'poll', poll)).json()).toMatchObject({ commands: [] });
		await call('/admin/revoke', { node: 'primary' });
		expect((await call(root + 'poll', poll)).status).toBe(401);
	} finally {
		await mf.dispose();
	}
});

test('a separately authenticated host cannot act as owner or read another queue', async () => {
	const { mf, call, enable } = await fixture();
	try {
		await enable('starts');
		await call('/sync/machine', { runs: [run] });
		expect((await call(root + 'reserve', command)).status).toBe(202);
		const other = (name: string, input: unknown) => {
			const body = JSON.stringify(input),
				pathAndQuery = root + name;
			const authorization = new TrackerSyncAuthService('mock-scoped-other').authorizationHeader(
				{ method: 'POST', pathAndQuery, body },
				noon
			);
			return mf.dispatchFetch('http://localhost' + pathAndQuery, {
				method: 'POST',
				headers: { authorization, 'x-tracker-node': 'other' },
				body
			});
		};
		expect((await other('state', target)).status).toBe(403);
		expect((await other('reserve', command)).status).toBe(403);
		expect(await (await other('poll', poll)).json()).toMatchObject({ commands: [] });
		expect(
			(await other('result', { ...command, ...identity, actor: 'owner', status: 'applied' })).status
		).toBe(409);
	} finally {
		await mf.dispose();
	}
});

function signedHost(mf: Awaited<ReturnType<typeof fixture>>['mf']) {
	const local = {
		...run,
		node: target.host,
		state: 'running' as const,
		queued_at: 1,
		cli: 'fixture',
		model: '',
		rung: ''
	};
	const transition = vi.fn(async () => 'paused' as const);
	const delivery = { mode: 'tamper' };
	let prior: unknown;
	const tick = trackerAgentControl({
		store: createSpokeJournal('primary'),
		runs: { activeLocal: () => [local] },
		transition,
		link: {
			nodeScoped: true,
			link: 'hub',
			secret: 'mock-scoped-primary',
			now: () => noon,
			async transport({ pathAndQuery, method, body, headers }) {
				const response = await mf.dispatchFetch('http://localhost' + pathAndQuery, {
					method,
					body,
					headers
				});
				expect(response.status).toBe(200);
				const data = (await response.json()) as { commands: (typeof identity)[] };
				if (pathAndQuery !== root + 'poll') return data;
				if (delivery.mode === 'replay') return prior;
				prior = structuredClone(data);
				if (delivery.mode === 'tamper') data.commands[0].startedAt++;
				if (delivery.mode === 'replace') local.started_at++;
				return data;
			}
		}
	});
	return { tick, transition, local, delivery };
}

test('the signed Worker poll binds the host to the reserved incarnation across delivery', async () => {
	const { mf, call, enable } = await fixture();
	try {
		await enable('starts');
		await call('/sync/machine', { runs: [run] });
		expect((await call(root + 'reserve', command)).status).toBe(202);
		const { tick, transition, local, delivery } = signedHost(mf);
		const signal = new AbortController().signal;
		await expect(tick(signal)).rejects.toThrow('signature');
		delivery.mode = 'replay';
		await expect(tick(signal)).rejects.toThrow('signature');
		delivery.mode = 'replace';
		expect(await tick(signal)).toBe(1);
		expect(transition).not.toHaveBeenCalled();
		expect(await (await call(root + 'reserve', command)).json()).toEqual({
			...command,
			actor: 'owner',
			status: 'failed'
		});
		delivery.mode = 'normal';
		local.started_at = run.started_at;
		expect(
			(await call(root + 'reserve', { ...command, requestId: 'again', position: 1 })).status
		).toBe(202);
		expect(await tick(signal)).toBe(1);
		expect(transition).toHaveBeenCalledOnce();
		expect(await tick(signal)).toBe(0);
	} finally {
		await mf.dispose();
	}
});

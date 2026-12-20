import { measureWorkload } from '../../../../test/support/measureWorkload';
import { expect } from '../../../../test/verificationExpect';
import { test, vi } from 'vitest';
import { HubAgentController } from '../../src/controllers/HubAgentController';
import { outsider, project } from '../support/projectionFixture';
import { fixture, origin, start } from '../support/hubAgentFixture';

test.each(['viewer', 'commenter'] as const)(
	'%s cannot execute and its existing runs are revoked',
	async (role) => {
		const f = fixture(role);
		await expect(f.handle()).rejects.toMatchObject({ code: 'forbidden' });
		expect(f.executor.available).not.toHaveBeenCalled();
		expect(f.executor.execute).not.toHaveBeenCalled();
		expect(f.executor.revoke).toHaveBeenCalledWith(outsider.id, project.id);
	}
);

test('Write dispatches only the verified actor and project through a bound executor', async () => {
	const f = fixture(),
		response = await f.handle();
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ runId: 'run' });
	expect(f.executor.execute).toHaveBeenCalledWith(
		expect.objectContaining({
			actor: outsider,
			project: expect.objectContaining({ id: project.id, role: 'writer' }),
			method: 'startRun',
			payload: expect.objectContaining({ requestId: start.requestId, revision: start.revision }),
			authorize: expect.any(Function)
		})
	);
});

test('an absent or unavailable executor fails closed', async () => {
	const f = fixture();
	const request = new Request(`${origin}/api/projects/${project.id}/agent`, { method: 'POST' });
	const response = await new HubAgentController({
		api: f.api,
		projection: f.projection,
		actor: outsider,
		projectId: project.id,
		request
	}).handle();
	expect(response.status).toBe(503);
	f.executor.available.mockResolvedValue(false);
	expect((await f.handle()).status).toBe(503);
	expect(f.executor.execute).not.toHaveBeenCalled();
});

test('forged project context and stale revisions never reach execution', async () => {
	const f = fixture();
	await expect(
		f.handle({ ...start, input: { ...start.input, projectId: 'another-project' } })
	).rejects.toMatchObject({ code: 'invalid-input' });
	await expect(
		f.handle({ ...start, revision: { ...start.revision, commit: 'b'.repeat(40) } })
	).rejects.toMatchObject({ code: 'revision-mismatch' });
	expect(f.executor.execute).not.toHaveBeenCalled();
});

test('removing membership cancels this actor’s runs and denies the running authorization callback', async () => {
	const f = fixture();
	await f.handle();
	const { authorize } = f.executor.execute.mock.calls[0][0];
	f.records.members = f.records.members.filter((member) => member.actorId !== outsider.id);
	await expect(authorize()).rejects.toMatchObject({ code: 'forbidden' });
	expect(f.executor.revoke).toHaveBeenCalledWith(outsider.id, project.id);
});

test('contract proposals reach only an authorized executor at the verified branch tip', () =>
	measureWorkload('hub.controller.hub-agent', 'hosted-contract-admission', async () => {
		const f = fixture();
		const definition = {
			method: 'createPlan',
			revision: start.revision,
			input: {
				category: 'functions',
				title: 'Format totals',
				goal: 'Format a total',
				contract: { inputs: [], outputs: [], errors: [] }
			}
		};
		expect((await f.handle(definition)).status).toBe(200);
		expect(f.executor.execute).toHaveBeenLastCalledWith(
			expect.objectContaining({
				method: 'createPlan',
				payload: expect.objectContaining({
					revision: start.revision,
					input: expect.objectContaining(definition.input)
				})
			})
		);
		await expect(fixture('viewer').handle(definition)).rejects.toMatchObject({ code: 'forbidden' });
		await expect(
			f.handle({ ...definition, revision: { ...start.revision, commit: 'b'.repeat(40) } })
		).rejects.toMatchObject({ code: 'revision-mismatch' });
	}));

const pause = { method: 'pauseRun', requestId: start.requestId, input: { runId: 'mac#42' } };
const current = {
	actor: outsider.id,
	account: project.id,
	task: 'item',
	host: 'mac',
	run: 'mac#42',
	correlation: start.requestId,
	position: 3,
	online: true,
	state: 'running',
	allowed: ['pause', 'start', 'resume', 'status']
} as const;

test.each([
	[start, 'ready', 'running'],
	[pause, 'running', 'paused'],
	[{ ...pause, method: 'resumeRun' }, 'stalled', 'running'],
	[{ ...pause, method: 'runStatus' }, 'running', 'running']
] as const)(
	'bound executor verifies %o against current project and returns a receipt',
	async (body, state, next) => {
		const f = fixture();
		const runScope = vi.fn().mockResolvedValue({ ...current, state });
		f.executor.execute.mockImplementation(async ({ intent, authorize }) => {
			await authorize();
			return { ...intent, state: next };
		});
		const response = await f.handle(body, { ...f.executor, runScope });
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({ runId: 'mac#42', position: 3, status: next });
		expect(runScope).toHaveBeenCalledWith(
			expect.objectContaining({
				actor: outsider,
				project: expect.objectContaining({ id: project.id })
			}),
			start.requestId
		);
	}
);

test('run controls require write authority, scoped host and an exact current target', async () => {
	const f = fixture();
	const runScope = vi.fn().mockResolvedValue(current);
	const port = { ...f.executor, runScope };
	await expect(fixture('viewer').handle(pause, port)).rejects.toMatchObject({ code: 'forbidden' });
	expect(runScope).not.toHaveBeenCalled();
	expect((await f.handle(pause)).status).toBe(503);
	await expect(
		f.handle({ ...pause, input: { ...pause.input, host: 'other' } }, port)
	).rejects.toMatchObject({ code: 'invalid-input' });
	for (const patch of [
		{ actor: 'other' },
		{ account: 'another' },
		{ host: 'other' },
		{ run: 'mac#43' },
		{ allowed: [] }
	]) {
		runScope.mockResolvedValueOnce({ ...current, ...patch });
		expect((await f.handle(pause, port)).status).toBe(403);
	}
	runScope.mockResolvedValueOnce({ ...current, online: false });
	const waiting = await f.handle(pause, port);
	expect(waiting.status).toBe(202);
	expect(await waiting.json()).toMatchObject({ host: 'mac', status: 'waiting-for-computer' });
	expect(f.executor.execute).not.toHaveBeenCalled();
});

test('an identical retry uses the executor receipt and refuses a mismatched replay', async () => {
	const f = fixture();
	let receipt: unknown;
	let state: 'running' | 'paused' = 'running';
	let online = true;
	const port = { ...f.executor, runScope: async () => ({ ...current, state, online, receipt }) };
	f.executor.execute.mockImplementation(async ({ intent }) => {
		state = 'paused';
		online = false;
		return (receipt = { ...intent, state: 'paused' });
	});
	expect((await f.handle(pause, port)).status).toBe(200);
	expect((await f.handle(pause, port)).status).toBe(200);
	receipt = { ...current, correlation: 'other' };
	expect((await f.handle(pause, port)).status).toBe(502);
	receipt = null;
	expect((await f.handle(pause, port)).status).toBe(502);
	expect(f.executor.execute).toHaveBeenCalledTimes(1);
});

test('loss of membership during scoped execution revokes and withholds the receipt', async () => {
	const f = fixture();
	f.executor.execute.mockImplementation(async ({ intent }) => {
		f.records.members = f.records.members.filter((m) => m.actorId !== outsider.id);
		return { ...intent, state: 'paused' };
	});
	await expect(
		f.handle(pause, { ...f.executor, runScope: async () => current })
	).rejects.toMatchObject({ code: 'forbidden' });
	expect(f.executor.revoke).toHaveBeenCalledWith(outsider.id, project.id);
});

test('overlapping retries coalesce identical payloads and reject conflicting payloads', async () => {
	const f = fixture();
	const port = { ...f.executor, runScope: async () => ({ ...current, state: 'ready' as const }) };
	let finish!: () => void;
	const gate = new Promise<void>((resolve) => {
		finish = resolve;
	});
	f.executor.execute.mockImplementation(async ({ intent }) => {
		await gate;
		return { ...intent, state: 'running' };
	});
	const reordered = {
		...start,
		input: Object.fromEntries(Object.entries(start.input).reverse())
	};
	const conflict = { ...start, input: { ...start.input, text: 'Different prompt' } };
	// Projection reads can resolve out of order. Establish the winning payload before racing a conflict.
	const requests = [f.handle(start, port), f.handle(reordered, port)];
	try {
		await vi.waitFor(() => expect(port.execute).toHaveBeenCalledTimes(1));
		requests.push(f.handle(conflict, port));
		await requests[2];
	} finally {
		finish();
	}
	expect((await Promise.all(requests)).map((response) => response.status)).toEqual([200, 200, 409]);
	expect(port.execute).toHaveBeenCalledTimes(1);
});

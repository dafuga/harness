import { test, vi } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { TrackerSyncAuthService } from '../../../../src/services/networking-security/TrackerSyncAuthService';
import { hubAgentGateway } from '../../src/lib/factories/HubAgentGateway';
import { HubApiController } from '../../src/routes/api/[...path]/hub-api-controller/HubApiController';
import { actor, project, projectionFixture, outsider } from '../support/projectionFixture';
import { origin, start } from '../support/hubAgentFixture';

const config = {
	origin: 'https://worker.invalid',
	node: 'web',
	host: 'primary',
	key: 'synthetic'.repeat(5),
	project: project.id,
	trackerProject: 'Harness'
};
const requestId = start.requestId,
	runId = 'primary#9';
const pause = { method: 'pauseRun', input: { runId, position: 3 }, requestId };
const target = { host: 'primary', project: 'Harness', run: 9 };
const command = { ...target, action: 'pause', position: 3, requestId };
const running = { paused: false, pending: false, position: 3 };
const reply = (status: string, extra = {}) =>
	Response.json(
		{ ...command, actor: actor.id, status, ...extra },
		{ status: status === 'pending' ? 202 : 200 }
	);

function setup(user: typeof actor | null = actor, binding = config) {
	const f = projectionFixture();
	const send = vi.fn<typeof fetch>();
	const agent = hubAgentGateway(JSON.stringify(binding), actor.id, send as typeof fetch);
	const controller = new HubApiController({
		agent,
		auth: { actor: async () => user, handle: async () => null },
		connect: () => f
	});
	const call = (body: unknown = pause) =>
		controller.handle(
			new Request(origin + '/api/projects/' + project.id + '/agent', {
				method: 'POST',
				headers: { origin, 'content-type': 'application/json' },
				body: JSON.stringify(body)
			})
		);
	return { ...f, send, call };
}

test('only a configured signed owner peer may submit a reservation after state', async () => {
	const { send, call } = setup();
	send.mockResolvedValueOnce(Response.json(running)).mockResolvedValueOnce(reply('pending'));
	const response = await call();
	expect(response.status).toBe(202);
	expect(await response.json()).toEqual({ status: 'pending', runId, position: 3 });
	expect(send).toHaveBeenCalledTimes(2);
	for (const [index, [url, init]] of send.mock.calls.entries()) {
		const pathAndQuery = '/sync/agent-controls/' + (index ? 'reserve' : 'state');
		expect(String(url)).toBe(config.origin + pathAndQuery);
		expect(init?.redirect).toBe('error');
		const headers = new Headers(init?.headers);
		expect(headers.get('x-tracker-node')).toBe(config.node);
		const body = String(init?.body);
		expect(JSON.parse(body)).toEqual(index ? command : target);
		const valid = new TrackerSyncAuthService(config.key).verify(
			{ method: String(init?.method), pathAndQuery, body },
			headers.get('authorization') ?? undefined
		);
		expect(valid).toBe(true);
	}
});

test.each(['pending', 'paused', 'running'])(
	'status reads %s without a reservation',
	async (status) => {
		const { send, call } = setup();
		send.mockResolvedValueOnce(
			Response.json({ ...running, pending: status === 'pending', paused: status === 'paused' })
		);
		const response = await call({ ...pause, method: 'runStatus' });
		expect(response.status).toBe(status === 'pending' ? 202 : 200);
		expect(await response.json()).toEqual({ status, runId, position: 3 });
		expect(send).toHaveBeenCalledTimes(1);
	}
);

test('exact durable replay returns applied, while mismatched and failed receipts never succeed', async () => {
	for (const [receipt, code] of [
		[reply('applied'), 200],
		[reply('failed'), 409],
		[reply('applied', { actor: 'other' }), 502],
		[reply('applied', { position: 2 }), 502],
		[reply('applied', { requestId: 'other' }), 502],
		[new Response(null, { status: 409 }), 409]
	] as const) {
		const { send, call } = setup();
		send
			.mockResolvedValueOnce(Response.json({ ...running, paused: true, position: 4 }))
			.mockResolvedValueOnce(receipt);
		const result = await call();
		expect(result.status).toBe(code);
		if (code === 200) expect(await result.json()).toEqual({ status: 'paused', runId, position: 3 });
	}
});

test('resume is successful only on correlated application', async () => {
	const { send, call } = setup();
	send
		.mockResolvedValueOnce(Response.json({ ...running, paused: true }))
		.mockResolvedValueOnce(reply('applied', { action: 'resume' }));
	const response = await call({ ...pause, method: 'resumeRun' });
	expect(await response.json()).toEqual({ status: 'running', runId, position: 3 });
});

test('reject missing binding, untrusted origins, non-members, wrong projects and forged scope before IO', async () => {
	for (const raw of [
		undefined,
		'{',
		JSON.stringify({ ...config, origin: 'http://worker.invalid' })
	])
		expect(hubAgentGateway(raw, actor.id)).toBeUndefined();
	for (const f of [setup(null), setup(outsider), setup(actor, { ...config, project: 'another' })]) {
		expect((await f.call()).ok).toBe(false);
		expect(f.send).not.toHaveBeenCalled();
	}
	const f = setup();
	for (const body of [
		start,
		{ ...pause, input: { runId: 'other#9' } },
		{ ...pause, input: { runId: 'primary#999999999999999999' } },
		{ ...pause, key: 'client' }
	]) {
		expect((await f.call(body)).ok).toBe(false);
	}
	expect(f.send).not.toHaveBeenCalled();
});

test('revoking ownership after state prevents reservation', async () => {
	const f = setup();
	f.send.mockImplementationOnce(async () => {
		f.records.projects[0].ownerId = outsider.id;
		return Response.json(running);
	});
	expect((await f.call()).ok).toBe(false);
	expect(f.send).toHaveBeenCalledTimes(1);
});

test('offline, malformed and stale state cannot be treated as applied', async () => {
	for (const [value, code] of [
		[new Response(null, { status: 409 }), 409],
		[Response.json({}), 502],
		[Response.json({ ...running, position: 2 }), 409],
		[new Response(null, { status: 503 }), 503]
	] as const) {
		const f = setup();
		f.send.mockResolvedValueOnce(value);
		expect((await f.call()).status).toBe(code);
		expect(f.send).toHaveBeenCalledTimes(1);
	}
});

test('gateway injects the private control binding only at the project agent endpoint', async () => {
	const runtime = await import('../../src/routes/api/[...path]/hubRuntime');
	const { serveHubApiGateway } = await import('../../src/lib/factories/hubApiFactoryHandlers');
	const f = projectionFixture();
	const stub = vi.spyOn(runtime, 'hubRuntime').mockImplementation(() => ({
		projectOwnerId: actor.id,
		auth: { actor: async () => actor, handle: async () => null },
		connect: () => f
	}));
	const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(running));
	vi.stubGlobal('fetch', send);
	try {
		const request = () =>
			new Request(origin + '/api/projects/' + project.id + '/agent', {
				method: 'POST',
				headers: { origin, 'content-type': 'application/json' },
				body: JSON.stringify({ ...pause, method: 'runStatus' })
			});
		const platform = {
			env: { HARNESS_TRACKER_AGENT_GATEWAY: JSON.stringify(config) }
		} as unknown as App.Platform;
		expect((await serveHubApiGateway({ request: request(), platform })).status).toBe(200);
		expect(
			(
				await serveHubApiGateway({
					request: request(),
					platform: { env: { HARNESS_TRACKER_AGENT_GATEWAY: undefined } } as unknown as App.Platform
				})
			).status
		).toBe(503);
		const read = new Request(origin + '/api/projects/' + project.id);
		await serveHubApiGateway({ request: read, platform });
		expect(stub.mock.results.at(-1)?.value.agent).toBeUndefined();
		expect(send).toHaveBeenCalledTimes(1);
	} finally {
		vi.unstubAllGlobals();
		stub.mockRestore();
	}
});

import { expect, test, vi } from 'vitest';
import { serveRunControl } from '../../src/lib/factories/AgentsServerFactory.control';
import { hubAgentGateway } from '../../src/lib/factories/HubAgentGateway';
import { actor, outsider, project, projectionFixture } from '../support/projectionFixture';
import { origin, start } from '../support/hubAgentFixture';

const config = {
	origin: 'https://worker.invalid',
	node: 'web',
	host: 'primary',
	key: 'synthetic'.repeat(5),
	project: project.id,
	trackerProject: 'Harness'
};
const { requestId } = start;
const command = { host: 'primary', project: 'Harness', run: 9, position: 3, requestId };
const running = { paused: false, pending: false, position: 3 };
const receipt = (action: string, status: string) =>
	Response.json(
		{ ...command, action, actor: actor.id, status },
		{ status: status === 'pending' ? 202 : 200 }
	);

function setup(user: typeof actor | null = actor) {
	const f = projectionFixture();
	const send = vi.fn<typeof fetch>();
	const agent = hubAgentGateway(JSON.stringify(config), actor.id, send as typeof fetch);
	const runtime = {
		agent,
		auth: { actor: async () => user, handle: async () => null },
		connect: () => f
	};
	const call = async (
		action = 'pause',
		{ run = 'primary#9', from = origin, body = { requestId, position: 3 } as object } = {}
	) => {
		const request = new Request(`${origin}/api/runs/${encodeURIComponent(run)}/${action}`, {
			method: 'POST',
			headers: { origin: from, 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
		const response = await serveRunControl(request, runtime);
		return [response.status, await response.json()];
	};
	return { ...f, send, call };
}
const answers = (send: ReturnType<typeof setup>['send'], state: object, reply: Response) =>
	send.mockResolvedValueOnce(Response.json(state)).mockResolvedValueOnce(reply);
const runId = 'primary#9';

test('a pause waits until the computer confirms it, then says paused', async () => {
	const waiting = setup();
	answers(waiting.send, running, receipt('pause', 'pending'));
	expect(await waiting.call()).toEqual([202, { status: 'pending', position: 3, runId }]);
	const done = setup();
	answers(done.send, { ...running, paused: true, position: 4 }, receipt('pause', 'applied'));
	expect(await done.call()).toEqual([200, { status: 'paused', position: 3, runId }]);
	const resumed = setup();
	answers(resumed.send, { ...running, paused: true }, receipt('resume', 'applied'));
	expect(await resumed.call('resume')).toEqual([200, { status: 'running', position: 3, runId }]);
});

test('a stale position is refused and nothing is sent', async () => {
	const f = setup();
	f.send.mockResolvedValueOnce(Response.json({ ...running, position: 5 }));
	expect(await f.call()).toEqual([409, { error: 'request-conflict' }]);
	expect(f.send).toHaveBeenCalledTimes(1);
});

test('a lost or unproven answer is never a pause', async () => {
	for (const [reply, answer] of [
		[new Response(null, { status: 503 }), [503, { error: 'executor-offline' }]],
		[new Response('x'.repeat(5000)), [503, { error: 'executor-offline' }]],
		[new Response(null, { status: 409 }), [409, { error: 'request-conflict' }]],
		[receipt('resume', 'applied'), [502, { error: 'unconfirmed' }]]
	] as const) {
		const f = setup();
		answers(f.send, running, reply);
		expect(await f.call()).toEqual(answer);
	}
});

test('only the owner, from the Hub page, on that computer, reaches the tracker', async () => {
	const refused = [
		await setup(null).call(),
		await setup(outsider).call(),
		await setup().call('pause', { from: 'https://elsewhere.invalid' }),
		await setup().call('pause', { run: 'other#9' }),
		await setup().call('pause', { body: { requestId } }),
		await setup().call('pause', { body: { requestId, position: 3, method: 'startRun' } })
	];
	expect(refused.map(([status]) => status)).toEqual([401, 403, 403, 403, 400, 400]);
});

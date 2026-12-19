import { expect, test, vi } from 'vitest';
import { agentsRoute, AgentsServerFactory } from '../../src/lib/factories/AgentsServerFactory';
import { POST } from '../../src/routes/api/hub-home/agents/+server';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { OTHER, overviewFixture } from '../support/trackerOverviewFixture';
import { homeRequest } from '../support/hubHomeFixture';

const target = { actor: 'owner', account: 'account', task: 'task', host: 'mac', run: 'mac#42' };
const scope = {
	...target,
	correlation: 'operation',
	allowed: ['start', 'pause', 'resume', 'status'],
	online: true,
	state: 'running',
	position: 7
} as const;
const body = { ...target, correlation: 'operation', action: 'pause' };
const ack = { ...body, state: 'paused', position: 7 };

test('membership delegates to real Home owner checks, storage and removal', async () => {
	const fixture = overviewFixture();
	const handler = agentsRoute(({ request }) => serveHubHome(request, fixture.homeDeps()));
	const cookie = await fixture.browser();
	const change = (method: string, session = cookie) =>
		handler({ request: homeRequest(method, { cookie: session }, '/agents', { id: 'harbor' }) });
	expect((await change('POST', await fixture.browser(OTHER))).status).toBe(404);
	expect(await (await change('POST')).json()).toEqual({ controlled: ['harbor'] });
	expect(await (await change('DELETE')).json()).toEqual({ controlled: [] });
});

test('route rejects another Home operation before dispatch', async () => {
	const request = homeRequest('POST', {}, '/chat', {});
	expect((await POST({ request })).status).toBe(404);
});

test.each([
	'actor',
	'account',
	'task',
	'host',
	'run',
	'correlation',
	'action',
	'position',
	'state'
])('reject receipt with wrong %s', async (key) => {
	const other: Record<string, unknown> = {
		run: 'mac#43',
		action: 'resume',
		position: 6,
		state: 'running'
	};
	expect(
		await AgentsServerFactory(body, scope, async () => ({ ...ack, [key]: other[key] ?? 'other' }))
	).toEqual({ status: 'unconfirmed' });
});

test('refuse invalid scope, injected commands, stale run and invalid transitions before IO', async () => {
	const host = vi.fn();
	for (const patch of [
		{ actor: 'other' },
		{ account: 'other' },
		{ task: 'other' },
		{ host: 'other' },
		{ run: 'mac#1' },
		{ correlation: '' },
		{ correlation: 'stale' },
		{ command: 'cmd' },
		{ receipt: ack },
		{ task: '../x' },
		{ action: 'resume' },
		{ action: 'start' }
	])
		expect(await AgentsServerFactory({ ...body, ...patch }, scope, host)).toEqual({
			status: 'denied'
		});
	expect(await AgentsServerFactory(body, { ...scope, allowed: [] }, host)).toEqual({
		status: 'denied'
	});
	expect(host).not.toHaveBeenCalled();
});

test('offline and stalled states preserve position without sending a command', async () => {
	const host = vi.fn();
	expect(
		await AgentsServerFactory(
			{ ...body, action: 'start' },
			{ ...scope, state: 'ready', online: false },
			host
		)
	).toEqual({ status: 'waiting-for-computer', host: 'mac', run: 'mac#42', position: 7 });
	expect(
		await AgentsServerFactory({ ...body, action: 'status' }, { ...scope, state: 'stalled' }, host)
	).toEqual({ status: 'stalled', run: 'mac#42', position: 7 });
	expect(host).not.toHaveBeenCalled();
});

test.each([
	['start', 'ready', 'running'],
	['pause', 'running', 'paused'],
	['resume', 'paused', 'running'],
	['resume', 'stalled', 'running'],
	['status', 'running', 'running']
] as const)('%s from %s requires bound receipt', async (action, state, next) => {
	const host = vi.fn(async (intent) => ({ ...intent, state: next }));
	expect(await AgentsServerFactory({ ...body, action }, { ...scope, state }, host)).toEqual({
		status: next,
		run: 'mac#42',
		position: 7
	});
	expect(host).toHaveBeenCalledWith({ ...body, action, position: 7 });
});

test('never report success on missing, failed or unavailable receipts', async () => {
	expect(await AgentsServerFactory(body, scope, async () => null)).toEqual({
		status: 'unconfirmed'
	});
	expect(
		await AgentsServerFactory(body, scope, async () => ({ ...ack, state: 'failed' }))
	).toMatchObject({ status: 'failed' });
	expect(
		await AgentsServerFactory(body, scope, async () => {
			throw Error('private');
		})
	).toEqual({ status: 'unavailable' });
});

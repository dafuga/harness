import { expect, it, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { trackerAgentControl } from '../../../src/services/projects-sessions/tracker-node-service/trackerAgentControl';
import type { TrackerAgentControlOptions } from '../../../src/services/projects-sessions/tracker-node-service/trackerAgentControl.types';
import { measureWorkload } from '../../support/measureWorkload';
import {
	createSpokeJournal,
	fixtureNode,
	fixtureSecret
} from './tracker-spoke-sync/trackerSpokeFixture';

const command = {
	actor: 'operator',
	project: 'demo',
	requestId: 'request',
	host: fixtureNode,
	run: '7',
	itemId: 'item',
	startedAt: 100,
	action: 'pause',
	position: 0
};
const row = {
	id: 7,
	node: fixtureNode,
	project: 'demo',
	started_at: 100,
	ended_at: null,
	state: 'running' as const,
	item_id: 'item',
	queued_at: 80,
	cli: 'fixture',
	model: '',
	rung: ''
};

function fixture(commands: unknown[] = [command]) {
	const controller = new AbortController();
	const { signal } = controller;
	const auth = new TrackerSyncAuthService(fixtureSecret);
	const results: unknown[] = [];
	const reply = vi.fn<() => unknown>(() => ({ accepted: true }));
	const transition = vi.fn<NonNullable<TrackerAgentControlOptions['transition']>>(
		async () => 'paused' as const
	);
	const activeLocal = vi.fn<TrackerAgentControlOptions['runs']['activeLocal']>(() => [row]);
	const options: TrackerAgentControlOptions = {
		store: createSpokeJournal(),
		runs: { activeLocal },
		transition,
		link: {
			nodeScoped: true,
			link: 'hub',
			secret: fixtureSecret,
			async transport(request, lifetime) {
				expect(lifetime).toBe(signal);
				expect(request.method).toBe('POST');
				expect(request.headers['x-tracker-node']).toBe(fixtureNode);
				expect(auth.verify(request, request.headers.authorization)).toBe(true);
				if (request.pathAndQuery === '/sync/agent-controls/poll') {
					expect(JSON.parse(request.body!)).toEqual({ nonce: expect.any(String) });
					const signature = auth.authorizationHeader({
						method: 'RESPONSE',
						pathAndQuery: request.pathAndQuery,
						body: JSON.stringify([fixtureNode, request.body, commands])
					});
					return { commands, signature };
				}
				expect(request.pathAndQuery).toBe('/sync/agent-controls/result');
				results.push(JSON.parse(request.body!));
				return reply();
			}
		}
	};
	const poll = trackerAgentControl(options);
	return {
		options,
		controller,
		signal,
		results,
		transition,
		activeLocal,
		reply,
		tick: () => poll(signal)
	};
}

it('signs both requests and retries a lost acknowledgement without repeating the action', () =>
	measureWorkload('service.projects-sessions-tracker-node', 'agent-control-retry', async () => {
		const client = fixture([command, { ...command, status: 'pending' }]);
		client.reply.mockImplementationOnce(() => {
			throw new Error('offline');
		});
		await expect(client.tick()).rejects.toThrow('offline');
		expect(await trackerAgentControl(client.options)(client.signal)).toBe(1);
		expect(client.transition).toHaveBeenCalledExactlyOnceWith(
			command,
			{ id: 7, itemId: 'item', startedAt: 100, expected: 'running' },
			client.signal
		);
		const applied = { ...command, status: 'applied' };
		expect(client.results).toEqual([applied, applied]);
	}));

it('keeps actor identities separate and requires paused state for resume', async () => {
	const commands = [command];
	const client = fixture(commands);
	await client.tick();
	commands[0] = { ...command, actor: 'second', action: 'resume', position: 1 };
	client.transition.mockResolvedValueOnce('running');
	await client.tick();
	expect(client.transition.mock.calls[1][1].expected).toBe('paused');
	expect(client.results[1]).toEqual({ ...commands[0], status: 'applied' });
});

it.each([{ nodeScoped: false }, { link: 'peer' as const }])('refuses unsafe link %o', (patch) => {
	const { options } = fixture();
	expect(() => trackerAgentControl({ ...options, link: { ...options.link, ...patch } })).toThrow();
});

it('never acknowledges another host or dispatches its commands', async () => {
	const client = fixture([{ ...command, host: 'remote' }]);
	expect(await client.tick()).toBe(0);
	expect(client.activeLocal).not.toHaveBeenCalled();
	expect(client.results).toEqual([]);
});

it.each([
	{},
	{ state: 'queued' },
	{ revision: 1 },
	{ ended_at: 101 },
	{ project: 'other' },
	{ item_id: 'replacement' },
	{ started_at: 101 },
	{ item_id: '' },
	{ started_at: null },
	{ node: 'remote' },
	{ id: 8 },
	{ state: 'verifying' }
])('rejects absent or mismatched run %o', async (patch) => {
	const client = fixture();
	client.activeLocal.mockReturnValue(
		Object.keys(patch).length ? [{ ...row, ...patch } as typeof row] : []
	);
	await client.tick();
	expect(client.transition).not.toHaveBeenCalled();
	expect(client.results).toEqual([{ ...command, status: 'failed' }]);
});

it.each(['07', '7.0', 'fixture-spoke#7', '0', '9007199254740992'])(
	'rejects ambiguous run %s',
	async (run) => {
		const client = fixture([{ ...command, run }]);
		await client.tick();
		expect(client.transition).not.toHaveBeenCalled();
		expect(client.results).toEqual([{ ...command, run, status: 'failed' }]);
	}
);

it.each([
	{ action: 'stop' },
	{ position: -1 },
	{ status: 'applied' },
	{ requestId: ' ' },
	{ actor: null }
])('validates the entire batch before acting %o', async (patch) => {
	const client = fixture([command, { ...command, ...patch }]);
	await expect(client.tick()).rejects.toThrow();
	expect(client.transition).not.toHaveBeenCalled();
});

it('reports unsupported controls, provider errors and unconfirmed outcomes as failed', async () => {
	for (const mode of ['unsupported', 'error', 'unchanged']) {
		const client = fixture([{ ...command, run: 7 }]);
		if (mode === 'unsupported') delete client.options.transition;
		if (mode === 'error') client.transition.mockRejectedValueOnce(new Error('provider'));
		if (mode === 'unchanged') client.transition.mockResolvedValueOnce('running');
		await client.tick();
		expect(client.results).toEqual([{ ...command, run: 7, status: 'failed' }]);
	}
});

it('rejects conflicting replays and negative acknowledgements', async () => {
	const commands = [command];
	const client = fixture(commands);
	client.reply.mockReturnValueOnce({ accepted: false });
	await expect(client.tick()).rejects.toThrow('rejected');
	commands[0] = { ...command, action: 'resume' };
	await expect(client.tick()).rejects.toThrow('Conflicting');
	expect(client.transition).toHaveBeenCalledTimes(1);
});

it('suppresses concurrent polls and checks cancellation after transport', async () => {
	const client = fixture();
	const first = client.tick();
	const second = client.tick();
	client.controller.abort();
	await expect(first).rejects.toThrow();
	expect(await second).toBe(0);
	expect(client.transition).not.toHaveBeenCalled();
});

it('rejects competing commands before dispatch and fences reused positions across actors', async () => {
	const commands = [command, { ...command, actor: 'other' }];
	const client = fixture(commands);
	await expect(client.tick()).rejects.toThrow('Conflicting');
	expect(client.transition).not.toHaveBeenCalled();
	commands.shift();
	await client.tick();
	commands[0] = command;
	await client.tick();
	expect(client.transition).toHaveBeenCalledTimes(1);
	expect(client.results[1]).toEqual({ ...command, status: 'failed' });
});

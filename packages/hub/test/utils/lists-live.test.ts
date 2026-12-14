import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { createLiveLists, type ListClient } from '../../src/lib/preview/lists-live';

const readAt = '2026-05-02T12:00:00.000Z';
const stamp = { readAt, changedAt: readAt, unreadable: 0 };
const task = { itemId: 't', title: 'First task', machine: null };
const agent: HomeAgent = {
	id: 'a', name: 'Atlas', state: 'working', sessions: 1, tasks: [task],
	subAgents: { sessions: 0, tasks: [] }, itemId: 't', task: 'Active task',
	machine: null, model: null, since: readAt, question: null, messages: []
};
const step = { id: 's', title: 'Check', done: true };
const plan = {
	id: 'p', title: 'Launch', project: 'Orchid', state: 'in-progress' as const,
	steps: [step], done: 3, total: 7, updatedAt: readAt
};
const reminder = { itemId: 'r', title: 'Call', at: readAt, repeats: null, updatedAt: readAt };

function ready<T>(rows: T, total: number, unreadable = 0) {
	return {
		state: 'ready' as const, linked: 1, answered: 1,
		value: { ...stamp, ...rows, total, unreadable }
	};
}

function mockClient() {
	return {
		agents: vi.fn<ListClient['agents']>().mockResolvedValue(ready({ agents: [agent] }, 51)),
		plans: vi.fn<ListClient['plans']>().mockResolvedValue(ready({ plans: [plan] }, 70)),
		reminders: vi.fn<ListClient['reminders']>().mockResolvedValue(ready({ reminders: [reminder] }, 101))
	};
}

const network = vi.fn(() => { throw new Error('Unexpected network or provider call'); });
beforeEach(() => {
	for (const name of ['fetch', 'WebSocket', 'XMLHttpRequest', 'EventSource']) vi.stubGlobal(name, network);
});
afterEach(() => {
	vi.unstubAllGlobals();
	expect(network).not.toHaveBeenCalled();
});

it('uses only the requested MOCK operation and exposes only page fields and checked totals', async () => {
	const client = mockClient();
	const lists = createLiveLists(client);
	expect(await lists.agents()).toEqual({
		state: 'ready',
		stale: false,
		data: {
			linked: 1,
			answered: 1,
			partial: false,
			readAt,
			total: 51,
			unreadable: 0,
			props: {
				agents: [
					{ id: 'a', name: 'Atlas', state: 'working', currentTask: 'Active task', machine: null }
				]
			}
		}
	});
	expect(client.agents).toHaveBeenCalledExactlyOnceWith();
	expect(client.plans).not.toHaveBeenCalled();
	expect(client.reminders).not.toHaveBeenCalled();
});

it('falls back to the first title only while active and keeps absent tasks blank', async () => {
	const client = mockClient();
	client.agents.mockResolvedValue(
		ready(
			{
				agents: [
					{ ...agent, task: '', state: 'needs-you' },
					{ ...agent, task: '', tasks: [] },
					{ ...agent, state: 'idle' },
					{ ...agent, state: 'offline' }
				]
			},
			4
		)
	);
	const result = await createLiveLists(client).agents();
	expect(result.data?.props.agents.map((row) => row.currentTask)).toEqual([
		'First task',
		'',
		'',
		''
	]);
});

it('keeps plan progress independent of listed steps and allows a missing project', async () => {
	const client = mockClient();
	const lists = createLiveLists(client);
	const result = await lists.plans();
	expect(result.data?.total).toBe(70);
	expect(result.data?.props.plans).toEqual([
		{
			id: 'p',
			title: 'Launch',
			project: 'Orchid',
			state: 'in-progress',
			steps: [step],
			stepsDone: 3,
			stepsTotal: 7
		}
	]);
	client.plans.mockResolvedValue(ready({ plans: [{ ...plan, project: null, steps: [] }] }, 1));
	expect((await lists.plans()).data?.props.plans[0]).toMatchObject({ project: null, steps: [] });
});

it('uses due before at and starts each receipt idle', async () => {
	const client = mockClient();
	const due = '2026-05-03T12:00:00.000Z';
	client.reminders.mockResolvedValue(
		ready({ reminders: [reminder, { ...reminder, itemId: 'b', due }] }, 101)
	);
	const result = await createLiveLists(client).reminders();
	expect(result.data?.total).toBe(101);
	expect(result.data?.props).toEqual({
		liveReminders: [
			{ id: 'r', title: 'Call', dueAt: readAt, receiptState: 'idle' },
			{ id: 'b', title: 'Call', dueAt: due, receiptState: 'idle' }
		]
	});
});

it('distinguishes unreadable rows, incomplete replies and confirmed empty results', async () => {
	const client = mockClient();
	client.agents
		.mockResolvedValueOnce(ready({ agents: [] }, 2, 2))
		.mockResolvedValueOnce({ ...ready({ agents: [] }, 0), linked: 2 })
		.mockResolvedValueOnce(ready({ agents: [] }, 0));
	const lists = createLiveLists(client);
	expect(await lists.agents()).toMatchObject({
		state: 'partial',
		data: { total: 2, unreadable: 2 }
	});
	expect(await lists.agents()).toMatchObject({
		state: 'partial',
		data: { linked: 2, answered: 1 }
	});
	expect(await lists.agents()).toMatchObject({
		state: 'ready',
		data: { total: 0, props: { agents: [] } }
	});
});

it.each([
	'not-connected',
	'none-linked',
	'list-unreadable',
	'no-answer',
	'update-app',
	'update-page',
	'tracker-unreadable'
] as const)('keeps %s distinct from empty', async (state) => {
	const client = mockClient();
	client.plans.mockResolvedValueOnce({ state });
	expect(await createLiveLists(client).plans()).toEqual({ state, data: null, stale: false });
});

it.each(['no-answer', 'tracker-unreadable', 'list-unreadable'] as const)(
	'isolates stale data on %s and recovers',
	async (state) => {
		const client = mockClient();
		const lists = createLiveLists(client);
		const first = await lists.plans();
		first.data!.props.plans[0].steps[0].title = 'Edited';
		client.plans.mockResolvedValue({ state });
		client.agents.mockResolvedValue({ state });
		expect(await lists.plans()).toMatchObject({
			state,
			stale: true,
			notice: expect.any(String),
			data: { readAt, total: 70, props: { plans: [{ steps: [step] }] } }
		});
		expect((await lists.agents()).data).toBeNull();
		expect((await createLiveLists(client).plans()).data).toBeNull();
		client.plans.mockResolvedValue(ready({ plans: [] }, 0));
		expect(await lists.plans()).toMatchObject({ state: 'ready', stale: false, data: { total: 0 } });
	}
);

it('serializes requests and discards pending, cached and queued reads on sign-out', async () => {
	const client = mockClient();
	const lists = createLiveLists(client);
	await lists.reminders();
	const pending = Promise.withResolvers<Awaited<ReturnType<ListClient['agents']>>>();
	client.agents.mockReturnValueOnce(pending.promise);
	const first = lists.agents();
	const second = lists.plans();
	await Promise.resolve();
	expect(client.agents).toHaveBeenCalledOnce();
	expect(client.plans).not.toHaveBeenCalled();
	lists.forget();
	pending.resolve(ready({ agents: [agent] }, 1));
	for (const read of [first, second, lists.reminders()]) {
		expect(await read).toEqual({ state: 'not-connected', stale: false, data: null });
	}
	expect(client.plans).not.toHaveBeenCalled();
	expect(client.reminders).toHaveBeenCalledOnce();
});

it('clears other lists when unlinked and sanitizes rejected reads', async () => {
	const client = mockClient();
	const lists = createLiveLists(client);
	await lists.agents();
	client.plans.mockResolvedValueOnce({ state: 'none-linked' });
	await lists.plans();
	client.agents.mockRejectedValueOnce(new Error('Private detail'));
	expect(await lists.agents()).toEqual({ state: 'no-answer', stale: false, data: null });
	expect((await lists.agents()).state).toBe('ready');
});

import { afterEach, expect, test, vi } from 'vitest';
import { createHubPersonalClient } from '../../../src/components/projects-sessions/hubPersonalClient.svelte';

const empty = {
	scope: 'both',
	agents: [],
	drafts: [],
	replyTasks: [],
	reminders: [],
	calendarItems: [],
	chess: null
};
const savesNothingLive = [
	'createAgent',
	'addTool',
	'addChannel',
	'removeChannel',
	'sendChat'
] as const;

function serve(snapshot: object) {
	const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => Response.json(snapshot));
	vi.stubGlobal('fetch', fetcher);
	return fetcher;
}

afterEach(() => vi.unstubAllGlobals());

test('before it loads and on the live Hub, the client offers no action it cannot save', async () => {
	const fetcher = serve({ ...empty, mock: false });
	const client = createHubPersonalClient();
	for (const name of savesNothingLive) expect(client.actions[name]).toBeUndefined();
	await client.load();
	expect(client.snapshot?.mock).toBe(false);
	for (const name of savesNothingLive) expect(client.actions[name]).toBeUndefined();
	await client.actions.setScope('personal');
	expect(client.scope).toBe('personal');
	expect(fetcher).toHaveBeenCalledTimes(1);
});

test('in mock mode the same actions exist and post what was entered', async () => {
	const fetcher = serve({ ...empty, mock: true });
	const client = createHubPersonalClient();
	await client.load();
	for (const name of savesNothingLive) expect(client.actions[name]).toBeTypeOf('function');
	await client.actions.createAgent?.({
		name: 'Dad',
		area: 'personal',
		instructions: '',
		follows: [],
		tools: []
	});
	const [url, init] = fetcher.mock.calls.at(-1)!;
	expect(url).toBe('/api/hub-personal');
	expect(JSON.parse(String(init?.body))).toEqual({
		action: 'create-agent',
		name: 'Dad',
		scope: 'personal'
	});
	await client.actions.sendChat?.('dad', 'Nf3');
	expect(client.snapshot?.messages).toMatchObject([{ agentId: 'dad', from: 'you', text: 'Nf3' }]);
});

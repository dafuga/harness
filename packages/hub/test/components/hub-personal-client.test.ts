import { afterEach, expect, test, vi } from 'vitest';
import { createHubPersonalClient } from '../../src/components/projects-sessions/hubPersonalClient.svelte';

afterEach(() => vi.unstubAllGlobals());

const snapshot = { mock: true, scope: 'all', drafts: [], agents: [], replyTasks: [] };

async function setup() {
	const request = vi.fn().mockResolvedValueOnce(Response.json(snapshot));
	vi.stubGlobal('fetch', request);
	const client = createHubPersonalClient();
	await client.load();
	return { ...client.actions, client, request };
}

test('web draft mutations reject unavailable and refused requests', async () => {
	const { sendDraft, discardDraft, editDraft, request } = await setup();
	await expect(createHubPersonalClient().actions.sendDraft('one', 3)).rejects.toThrow();
	request.mockImplementation(async () =>
		Response.json({ error: 'revision-conflict' }, { status: 409 })
	);
	await expect(sendDraft('one', 3)).rejects.toThrow();
	await expect(discardDraft('one', 3)).rejects.toThrow();
	await expect(editDraft('one', 3, 'new')).rejects.toThrow();
});

test('a successful HTTP response still needs a matching sent receipt', async () => {
	const { sendDraft, request, client } = await setup();
	const sent = { id: 'one', revision: 4, status: 'sent' };
	request.mockResolvedValueOnce(Response.json({ ...snapshot, drafts: [sent] }));
	await expect(sendDraft('one', 3)).rejects.toThrow();
	expect(client.snapshot?.drafts).toEqual([]);
	const confirmed = { ...sent, receipt: { at: 'now' } };
	request.mockResolvedValueOnce(Response.json({ ...snapshot, drafts: [confirmed] }));
	await sendDraft('one', 3);
	expect(client.snapshot?.drafts).toEqual([confirmed]);
});

test('only accepted chat appears, immediately and once', async () => {
	const { sendChat, request, client } = await setup();
	request.mockResolvedValueOnce(new Response(null, { status: 403 }));
	await expect(sendChat('dad', 'refused')).rejects.toThrow();
	expect(client.snapshot?.messages).toEqual([]);
	request.mockResolvedValueOnce(Response.json(snapshot));
	await sendChat('dad', 'accepted');
	expect(client.snapshot?.messages).toMatchObject([{ agentId: 'dad', text: 'accepted' }]);
});

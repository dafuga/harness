import { expect, test } from 'vitest';
import { ChatServerFactory, scopedChat } from '../../src/lib/factories/chatServerFactory';
import { ChatFactory as chat } from '../../src/lib/factories/chatFactory';
import { serveHubHome } from '../../src/routes/api/hub-home/homePolicy';
import { overviewFixture, OTHER } from '../support/trackerOverviewFixture';
import { agent, homeRequest, id, payload, sheets } from '../support/hubHomeFixture';

const session = { ...agent, id: 'harbor', name: 'Harbor', runId: 'mb2#104' };
const target = {
	instanceId: session.runId,
	target: 'task' as const,
	agentId: session.id,
	itemId: session.itemId
};
test('authenticated task send, retry, native claim and confirmed delivery through D1', async () => {
	const { db, close } = await sheets();
	try {
		const fixture = overviewFixture();
		const deps = { ...fixture.homeDeps(), db };
		const cookie = await fixture.browser();
		const bearer = await fixture.native();
		const home = { ...payload, agents: [agent, session] };
		const publish = () => serveHubHome(homeRequest('PUT', { bearer }, '', home), deps);
		const scope = { ...target, accountId: fixture.owner! };
		const draft = chat.edit([], scope, id, 'ship it')[0];
		const send = chat.send(draft)!;
		const post = (body: object, auth: { cookie?: string; bearer?: string } = { cookie }) =>
			scopedChat(homeRequest('POST', auth, '/chat', body), deps);
		expect(await (await publish()).json()).toEqual({ messages: [] });
		for (const auth of [{}, { bearer }, { cookie: await fixture.browser(OTHER) }])
			expect((await post(send.intent, auth)).status).toBe(404);
		const changed = (change: object) => post({ ...send.intent, scope: { ...scope, ...change } });
		expect((await changed({ accountId: 'other' })).status).toBe(400);
		for (const change of [{ instanceId: 'mb2#103' }, { agentId: 'another' }, { itemId: 'another' }])
			expect(await (await changed(change)).json()).toMatchObject({ status: 'refused' });
		expect(await (await publish()).json()).toEqual({ messages: [] });
		const response = await post(send.intent);
		expect(response.status).toBe(202);
		expect(await response.json()).toEqual({ scope, id, status: 'queued' });
		expect((await post(send.intent)).status).toBe(202);
		const { messages } = (await (await publish()).json()) as { messages: { id: string }[] };
		expect(messages).toEqual([
			{
				id: expect.any(String),
				kind: 'message',
				question: null,
				agentId: session.id,
				itemId: session.itemId,
				runId: session.runId,
				text: 'ship it'
			}
		]);
		expect(await (await publish()).json()).toEqual({ messages: [] });
		const finish = homeRequest('PUT', { bearer }, '/chat', { id: messages[0].id, status: 'sent' });
		expect((await serveHubHome(finish, deps)).ok).toBe(true);
		const poll = chat.poll({ ...draft, state: 'accepted' })!;
		const check = homeRequest('POST', { cookie }, '/chat', poll.intent);
		check.headers.set('x-hub-chat', poll.headers['x-hub-chat']);
		expect(await (await scopedChat(check, deps)).json()).toEqual({ scope, id, status: 'sent' });
		expect(await (await post(send.intent)).json()).toEqual({ scope, id, status: 'sent' });
		expect(await (await publish()).json()).toEqual({ messages: [] });
		expect((await changed({ target: 'agent' })).status).toBe(202);
	} finally {
		await close();
	}
}, 30000);

test('rejects invalid read scopes, non-POST routes, query strings, and malformed JSON', async () => {
	const fixture = overviewFixture();
	const deps = fixture.homeDeps();
	const cookie = await fixture.browser();
	const scope = { ...target, accountId: fixture.owner! };
	const history = { scope, messages: [] };
	expect(ChatServerFactory.read({ ...scope, accountId: ' ' }, history)).toBeNull();
	expect(ChatServerFactory.read({ ...scope, agentId: 'other' }, history)).toBeNull();
	expect((await scopedChat(homeRequest('GET', { cookie }, '/chat'), deps)).status).toBe(404);
	expect((await scopedChat(homeRequest('POST', { cookie }, '/chat?x=1'), deps)).status).toBe(404);
	const base = homeRequest('POST', { cookie }, '/chat');
	const badJson = new Request(base.url, {
		method: 'POST',
		headers: base.headers,
		body: '{'
	});
	expect((await scopedChat(badJson, deps)).status).toBe(400);
	const badUuid = homeRequest('POST', { cookie }, '/chat', {
		scope,
		id: 'not-a-uuid',
		text: 'hello'
	});
	expect((await scopedChat(badUuid, deps)).status).toBe(400);
});

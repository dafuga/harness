import { expect, test } from 'vitest';
import { config, fixture, id, fleet, replicate, chatLink, onlineFleet } from './trackerChatFixture';

test('MOCK fresh and upgrade migration preserves caller transaction, journal index and version', async () => {
	const f = fixture();
	f.db.exec('PRAGMA user_version=73; CREATE INDEX IF NOT EXISTS ops_hlc ON ops(hlc); BEGIN');
	f.open();
	expect(f.db.isTransaction).toBe(true);
	expect(f.db.prepare('SELECT * FROM chat_sessions').all()).toEqual([]);
	f.db.exec('ROLLBACK');
	expect(
		f.db.prepare("SELECT name FROM sqlite_master WHERE name='chat_sessions'").get()
	).toBeUndefined();
	const row = await f.create();
	f.db.close();
	const g = fixture(f.path);
	g.open();
	expect((await g.call('chat-sessions')).body).toEqual([row]);
	expect(g.db.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: 73 });
	expect(g.db.prepare("PRAGMA index_info('ops_hlc')").get()).toMatchObject({ name: 'hlc' });
	expect(g.db.isTransaction).toBe(false);
});

test('MOCK stores, delivers once, serializes and records final replies, then resumes on reopen', async () => {
	const f = fixture();
	const row = await f.create();
	expect(row).toMatchObject({ ...config, node: 'mock', state: 'active' });
	const turn = Promise.withResolvers<string>();
	f.sendTurn.mockReturnValueOnce(turn.promise);
	expect((await f.send(row.id)).status).toBe(201);
	expect((await f.send(row.id)).status).toBe(200);
	await f.send(row.id, 'c' + id.slice(1));
	f.open(); // Reinitializing this owner must not interrupt a live turn.
	expect(f.thread(row.item_id).map((m) => m.status)).toEqual(['delivered', 'stored']);
	expect(f.sendTurn).toHaveBeenCalledTimes(1);
	turn.resolve('answer');
	await turn.promise;
	await Promise.resolve();
	expect(f.thread(row.item_id)).toMatchObject([
		{ status: 'acknowledged', replies: [{ text: 'answer' }] },
		{ status: 'acknowledged', replies: [{ text: 'final hello' }] }
	]);
	f.db.close();
	const g = fixture(f.path);
	await g.send(row.id, 'd' + id.slice(1));
	expect(g.chatAdapter).toHaveBeenCalledWith(
		expect.objectContaining({ conversation_id: 'fixture-id' })
	);
	expect(g.thread(row.item_id)).toHaveLength(3);
});

test('MOCK CoS adapter, refusal without leaking provider details, stop fences late replies', async () => {
	const f = fixture();
	const row = (await f.call('chat-sessions', { ...config, role: 'cos' })).body;
	f.sendTurn.mockRejectedValueOnce(new Error('private details'));
	await f.call('messages', { target: 'cos', id, text: 'test' });
	expect(f.thread(row.item_id)[0]).toMatchObject({
		status: 'refused',
		target: { kind: 'chat', sessionId: row.id }
	});
	expect(JSON.stringify(f.thread(row.item_id))).not.toContain('private details');
	const turn = Promise.withResolvers<string>();
	f.sendTurn.mockReturnValueOnce(turn.promise);
	await f.send(row.id, 'd' + id.slice(1));
	await f.send(row.id, 'e' + id.slice(1));
	expect((await f.call('chat-sessions/' + row.id + '/stop', {})).status).toBe(200);
	turn.resolve('late');
	await turn.promise;
	expect(f.stop).toHaveBeenCalled();
	expect(f.thread(row.item_id).map((m) => m.status)).toEqual(['refused', 'refused', 'refused']);
	expect(f.thread(row.item_id).flatMap((m) => m.replies)).toEqual([]);
	expect((await f.send(row.id)).status).toBe(409);
	expect((await f.call('chat-sessions', { sessionId: row.id })).body.state).toBe('active');
});

test('MOCK exact local identity, isolated threads and invalid requests', async () => {
	const f = fixture();
	expect((await f.call('chat-sessions', { ...config, provider: 'bad' })).status).toBe(400);
	expect((await f.call('chat-sessions', { ...config, node: 'remote' })).status).toBe(400);
	const one = await f.create(),
		two = await f.create();
	expect(one.item_id).not.toBe(two.item_id);
	expect((await f.send(one.id.slice(0, 5))).status).toBe(404);
	await f.send(two.id);
	expect(f.thread(one.item_id)).toEqual([]);
	const g = fixture(f.path, 'remote');
	expect((await g.call('chat-sessions')).body).toEqual([]);
	expect((await g.send(one.id)).status).toBe(404);
	expect(g.chatAdapter).not.toHaveBeenCalled();
});

test('MOCK restart refuses ambiguous in-flight turn and drains only unsent work', async () => {
	const f = fixture();
	const row = await f.create();
	f.sendTurn.mockReturnValueOnce(new Promise(() => {}));
	await f.send(row.id);
	await f.send(row.id, 'c' + id.slice(1));
	f.db.close();
	const g = fixture(f.path);
	g.open();
	await Promise.resolve();
	expect(g.sendTurn).toHaveBeenCalledTimes(1);
	expect(g.thread(row.item_id)).toMatchObject([
		{ status: 'refused', replies: [] },
		{ status: 'acknowledged', replies: [{ text: 'final hello' }] }
	]);
	expect(g.db.prepare('SELECT * FROM chat_pending').all()).toEqual([]);
});

test('MOCK disabled and failed providers cannot create orphan items or expose errors', async () => {
	const f = fixture();
	const api = f.disabled();
	const response = await api.handle(
		new Request('http://localhost/chat-sessions', { method: 'POST', body: JSON.stringify(config) })
	);
	expect(response.status).toBe(503);
	f.chatAdapter.mockImplementationOnce(() => {
		throw new Error('private details');
	});
	const result = await f.call('chat-sessions', config);
	expect(result.status).toBe(503);
	expect(JSON.stringify(result.body)).not.toContain('private details');
	expect(f.db.prepare('SELECT id FROM items').all()).toEqual([]);
	f.db.exec(
		"CREATE TRIGGER reject_insert BEFORE INSERT ON chat_sessions BEGIN SELECT RAISE(ABORT,'fixture'); END"
	);
	expect((await f.call('chat-sessions', config)).status).toBe(500);
	expect(f.stop).toHaveBeenCalledTimes(1);
	expect(f.db.prepare('SELECT id FROM items').all()).toEqual([]);
	expect(f.db.prepare('SELECT seq FROM ops').all()).toEqual([]);
});

test('MOCK upgrading an existing journal preserves data and rolls back an incomplete migration', async () => {
	const f = fixture();
	const api = f.disabled();
	await api.handle(
		new Request('http://localhost/items', {
			method: 'POST',
			body: JSON.stringify({ title: 'Before chat', agent: 'mock' })
		})
	);
	const ops = f.db.prepare('SELECT * FROM ops').all();
	expect(ops).toHaveLength(1);
	f.db.exec('CREATE TABLE chat_pending(bad TEXT); BEGIN');
	expect(() => f.open()).toThrow();
	expect(f.db.isTransaction).toBe(true);
	expect(
		f.db.prepare("SELECT name FROM sqlite_master WHERE name='chat_sessions'").get()
	).toBeUndefined();
	f.db.exec('ROLLBACK; DROP TABLE chat_pending');
	f.open();
	f.open();
	expect(f.db.prepare('SELECT * FROM ops').all()).toEqual(ops);
	expect(f.db.prepare('SELECT title FROM items').get()).toMatchObject({ title: 'Before chat' });
});

test('MOCK journal routes a remote chat once through three nodes and returns its reply', async () => {
	const { hub, relay, host } = onlineFleet();
	const created = await hub.call('chat-sessions', { ...config, node: 'nuc' });
	expect(created.status).toBe(201);
	const row = created.body;
	await hub.send(row.id);
	replicate(hub, relay);
	expect((await relay.call('chat-sessions')).body).toEqual([row]);
	replicate(relay, host);
	replicate(hub, host);
	await Promise.resolve();
	replicate(host, hub);
	expect(hub.thread(row.item_id)).toMatchObject([
		{ status: 'acknowledged', replies: [{ text: 'final hello' }] }
	]);
	host.open();
	expect(host.sendTurn).toHaveBeenCalledExactlyOnceWith('hello');
	expect(hub.chatAdapter).not.toHaveBeenCalled();
	expect(relay.chatAdapter).not.toHaveBeenCalled();
});
test('MOCK advertises targets and refuses offline, missing binary and unknown model', async () => {
	const hub = fixture(undefined, 'primary', () => fleet);
	expect((await hub.call('chat-sessions/capabilities')).body).toEqual(fleet);
	const refusals = { mb2: 'offline', primary: 'agy', nuc: 'model' };
	for (const [node, error] of Object.entries(refusals)) {
		const result = await hub.call('chat-sessions', { ...config, node, model: 'missing' });
		expect(result.status).toBe(503);
		expect(result.body.error).toContain(error);
	}
	expect(hub.chatAdapter).not.toHaveBeenCalled();
});
test('MOCK owner rechecks provider after sync and refuses once despite replay', async () => {
	const hub = fixture(undefined, 'primary', () => fleet);
	const host = fixture(undefined, 'nuc', () => fleet.map((entry) => ({ ...entry, providers: {} })));
	host.open();
	const row = (await hub.call('chat-sessions', { ...config, node: 'nuc' })).body;
	expect(row.id).toBeDefined();
	await hub.send(row.id);
	replicate(hub, host);
	replicate(hub, host);
	replicate(host, hub);
	expect(hub.thread(row.item_id)).toMatchObject([{ status: 'refused' }]);
	expect(host.chatAdapter).not.toHaveBeenCalled();
});

test('MOCK sync transports host lifecycle and deduplicates concurrent senders', async () => {
	const { hub, host, link } = chatLink();
	const row = await host.create();
	await link.push();
	expect((await hub.call('chat-sessions')).body).toEqual([row]);
	await hub.send(row.id);
	await host.send(row.id);
	await link.pull();
	await link.push();
	expect(host.sendTurn).toHaveBeenCalledTimes(1);
	expect(hub.thread(row.item_id)).toMatchObject([{ status: 'acknowledged' }]);
	await host.call('chat-sessions/' + row.id + '/stop', {});
	await link.push();
	expect((await hub.send(row.id, 'd' + id.slice(1))).status).toBe(409);
	await host.call('chat-sessions', { sessionId: row.id });
	await link.push();
	expect((await hub.call('chat-sessions')).body[0].state).toBe('active');
});

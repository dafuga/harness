import { browserApi } from '../../src/routes/browserApi';
import { hubHomeReads } from '../../src/components/projects-sessions/hubHomeReads';
import { isPending } from '../../../reports/src/components/projects-sessions/hub-home/hubHomeMessages';
import { expect, test } from 'vitest';
import { ChatFactory as chat } from '../../src/lib/factories/chatFactory';
import { ChatServerFactory as server } from '../../src/lib/factories/chatServerFactory';
import type { ChatScope } from '../../src/lib/factories/chatFactory.types';

const scope: ChatScope = {
	accountId: 'owner',
	instanceId: 'mb2#104',
	target: 'agent',
	agentId: 'harbor',
	itemId: 'task-1'
};
const id = '548e9822-86b2-4b55-9a7f-beedac7525b8';
const draft = chat.edit([], scope, id, 'hello')[0];
const message = { id: 'a', text: 'one', at: '2026-12-01T01:00:00Z', from: 'you' as const };
const history = {
	scope,
	messages: [{ ...message, id: 'c', at: '2026-12-01T02:00:00Z' }, message, { ...message, id: 'b' }]
};

test('stable chronology without mutating history or inventing unavailable messages', () => {
	expect(server.read(scope, history)?.map((m) => m.id)).toEqual(['a', 'b', 'c']);
	expect(history.messages[0].id).toBe('c');
	expect(chat.project(scope, null, []).messages).toBeNull();
	expect(chat.project(scope, { scope, messages: [] }, []).messages).toEqual([]);
});

test.each([
	{ accountId: 'other' },
	{ instanceId: 'mb2#105' },
	{ agentId: 'other' },
	{ itemId: 'other' },
	{ target: 'task' as const }
])('switching %o isolates drafts, receipts and history', (change) => {
	const other = { ...scope, ...change };
	const drafts = chat.edit([draft], other, 'other', 'second');
	expect(chat.project(other, history, drafts)).toMatchObject({
		messages: null,
		draft: { text: 'second' }
	});
	expect(chat.project(scope, history, drafts).draft).toEqual(draft);
	expect(server.read(other, history)).toBeNull();
	const sending = chat.send(draft)!.draft;
	expect(chat.receive(sending, { scope: other, id, status: 'sent' })).toBe(sending);
	expect(chat.transcribe(draft, { ...draft, scope: other }, 'speech')).toBe(draft);
});

test('speech binds to the original draft and failed sends retry the same immutable intent', () => {
	const speech = chat.speech(draft)!;
	const edited = chat.edit([draft], scope, 'ignored', 'new')[0];
	expect(chat.transcribe(edited, speech, 'late')).toBe(edited);
	const merged = chat.transcribe(draft, speech, 'there');
	expect(merged).toMatchObject({ text: 'hello there', id });
	const first = chat.send(merged)!;
	const queued = chat.receive(first.draft, { scope, id, status: 'queued' })!;
	expect(queued.state).toBe('accepted');
	expect(chat.send(queued)).toBeNull();
	expect(chat.receive(queued, { scope, id: 'other', status: 'sent' })).toBe(queued);
	for (const status of ['refused', 'unconfirmed'] as const) {
		const failed = chat.receive(queued, { scope, id, status })!;
		expect(chat.edit([failed], scope, 'new', 'changed')).toEqual([failed]);
		expect(chat.send(failed)).toEqual(first);
	}
	expect(chat.receive(queued, { scope, id, status: 'sent' })).toBeNull();
});

test('blank ids are rejected, transcription avoids double spaces, and stale queued keeps failed retryable', () => {
	expect(chat.edit([], scope, '   ', 'hello')).toEqual([]);
	expect(chat.send({ ...draft, id: ' ' })).toBeNull();
	const trailing = chat.edit([], scope, id, 'hello ')[0];
	expect(chat.transcribe(trailing, chat.speech(trailing)!, ' world ')).toMatchObject({
		text: 'hello world'
	});
	const blank = chat.edit([], scope, id, '   ')[0];
	expect(chat.transcribe(blank, chat.speech(blank)!, ' world ')).toMatchObject({ text: 'world' });
	const first = chat.send(draft)!;
	const failed = chat.receive(first.draft, { scope, id, status: 'refused' })!;
	expect(failed.state).toBe('failed');
	expect(chat.receive(failed, { scope, id, status: 'queued' })).toBe(failed);
	expect(chat.send(failed)).toEqual(first);
	expect(chat.receive(failed, { scope, id, status: 'sent' })).toBeNull();
});

test('invalid or ambiguous targets never become a save intent', () => {
	const intent = chat.send(draft)!.intent;
	for (const invalid of [
		{ accountId: 'other' },
		{ instanceId: '' },
		{ agentId: 'cos' },
		{ target: 'both' },
		{ itemId: ' ' }
	])
		expect(server.prepare('owner', { ...intent, scope: { ...scope, ...invalid } })).toBeNull();
	expect(server.prepare('owner', { ...intent, id: '' })).toBeNull();
	expect(server.prepare('owner', { ...intent, actor: 'owner' })).toBeNull();
});

test('a pending message stays on the exact item and run it was sent to', () => {
	const saved = server.prepare(scope.accountId, { scope, id, text: 'hello' })!;
	const entry = { message: saved.message, receipt: { id, status: 'queued' as const } };
	const agent = { id: scope.agentId, itemId: scope.itemId, runId: scope.instanceId, messages: [] };
	expect(isPending(entry, agent)).toBe(true);
	expect(isPending(entry, { ...agent, runId: 'mb2#105' })).toBe(false);
	expect(isPending(entry, { ...agent, itemId: 'another-task' })).toBe(false);
	expect(isPending(entry, { ...agent, runId: null })).toBe(false);
});

test('the browser sends and polls the same scoped draft and rejects a changed actor', async () => {
	const calls: string[] = [];
	let owner = scope.accountId;
	const api = browserApi(async (url, init) => {
		expect(url).toBe('/api/hub-home/chat');
		expect(init?.method).toBe('POST');
		const mode = new Headers(init?.headers).get('x-hub-chat')!;
		calls.push(mode);
		const intent = JSON.parse(String(init?.body));
		expect(intent).toEqual({ id, text: 'hello', scope });
		return Response.json({ id, scope, status: mode === 'receipt' ? 'sent' : 'queued' });
	});
	const reads = hubHomeReads({
		api,
		actor: () => owner,
		linked: () => {},
		home: () => {},
		refresh: () => {}
	});
	try {
		const input = server.prepare(owner, { scope, id, text: 'hello' })!.message;
		expect((await reads.send(input)).status).toBe('queued');
		owner = 'another';
		expect((await reads.receipt(id)).status).toBe('refused');
		owner = scope.accountId;
		expect((await reads.receipt(id)).status).toBe('sent');
		expect(calls).toEqual(['scoped', 'receipt']);
	} finally {
		reads.close();
	}
});

test('Work creation refuses a missing encrypted link without contacting the hosted queue', async () => {
	let requests = 0;
	const reads = hubHomeReads({
		api: browserApi(async () => {
			requests++;
			return Response.json({ id, status: 'queued' });
		}),
		actor: () => 'owner',
		linked: () => {},
		home: () => {},
		refresh: () => {}
	});
	try {
		const result = await reads.send({
			id,
			kind: 'task-create',
			itemId: 'new:work',
			agentId: 'cos',
			project: 'harness',
			question: null,
			text: 'Review navigation'
		});
		expect(requests).toBe(0);
		expect(result).toEqual({ id, status: 'refused' });
	} finally {
		reads.close();
	}
});

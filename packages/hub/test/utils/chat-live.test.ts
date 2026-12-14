import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createChatLive, mapChiefMessages } from '../../src/lib/preview/chat-live';
import type { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';

const at = '2026-01-01T10:00:00Z';
const ready = {
	state: 'ready' as const,
	linked: 4,
	answered: 2,
	value: {
		readAt: at,
		changedAt: at,
		unreadable: 3,
		messages: [
			{
				id: 'z',
				text: 'Mock request',
				at,
				from: 'you' as const,
				messageId: 'm',
				status: 'acknowledged' as const
			},
			{ id: 'a', text: 'Mock reply', at, from: 'agent' as const, replyTo: 'm' }
		]
	}
};

const network = vi.fn(() => {
	throw new Error('MOCK cannot use the network');
});
beforeEach(() => {
	vi.stubGlobal('fetch', network);
});
afterEach(() => {
	vi.unstubAllGlobals();
	expect(network).not.toHaveBeenCalled();
});

function setup() {
	const chiefMessages = vi.fn<LinkedReadsService['chiefMessages']>().mockResolvedValue(ready);
	const send = vi
		.fn<LinkedReadsService['send']>()
		.mockImplementation(async ({ id }) => ({ id, status: 'sent' }));
	const close = vi.fn();
	const chat = createChatLive({ chiefMessages, send }, close);
	chat.bindings().onDraftChange('Mock draft');
	return { chat, chiefMessages, send, close };
}

test('MOCK maps only visible message fields in link order and keeps reply identities', async () => {
	const { chat, send, close } = setup();
	expect(await chat.read()).toBe('ready');
	const messages = mapChiefMessages(ready.value.messages);
	expect(messages).toEqual([
		{
			id: 'z',
			text: 'Mock request',
			author: 'you',
			time: at,
			messageId: 'm',
			deliveryState: 'acknowledged'
		},
		{ id: 'a', text: 'Mock reply', author: 'agent', time: at, replyTo: 'm', deliveryState: '' }
	]);
	expect(chat.bindings()).toEqual({
		messages,
		draft: 'Mock draft',
		close: expect.any(Function),
		onDraftChange: expect.any(Function),
		sendChiefMessage: expect.any(Function)
	});
	chat.bindings().close();
	expect(close).toHaveBeenCalledOnce();
	expect(chat.bindings().draft).toBe('Mock draft');
	expect(send).not.toHaveBeenCalled();
});

test('MOCK requires a successful read and an explicit Chief send before clearing a draft', async () => {
	const { chat, chiefMessages, send } = setup();
	const { sendChiefMessage } = chat.bindings();
	expect(await sendChiefMessage()).toBe(false);
	chiefMessages.mockResolvedValueOnce({ state: 'none-linked' });
	expect(await chat.read()).toBe('none-linked');
	expect(await sendChiefMessage()).toBe(false);
	await chat.read();
	expect(send).not.toHaveBeenCalled();
	expect(await sendChiefMessage()).toBe(true);
	expect(send).toHaveBeenCalledExactlyOnceWith({
		id: expect.stringMatching(/^[a-f0-9-]{36}$/),
		agentId: 'cos',
		itemId: 'cos',
		kind: 'message',
		question: null,
		text: 'Mock draft'
	});
	expect(chat.delivery).toBe('sent');
	expect(chat.bindings().draft).toBe('');
	expect(await sendChiefMessage()).toBe(false);
});

test.each(['queued', 'refused', 'unconfirmed', 'mismatch', 'throw', 'null'] as const)(
	'MOCK preserves the draft on %s without replay on refresh',
	async (outcome) => {
		const { chat, send } = setup();
		send.mockImplementationOnce(async ({ id }) => {
			if (outcome === 'throw') throw new Error('private');
			if (outcome === 'null') return null;
			if (outcome === 'mismatch') return { id: 'other', status: 'sent' };
			return { id, status: outcome };
		});
		await chat.read();
		expect(await chat.bindings().sendChiefMessage()).toBe(false);
		await chat.read();
		expect(chat.bindings().draft).toBe('Mock draft');
		const uncertain = ['throw', 'mismatch', 'unconfirmed'].includes(outcome);
		const expected = outcome === 'null' ? 'not-sent' : outcome;
		expect(chat.delivery).toBe(uncertain ? 'unconfirmed' : expected);
		if (uncertain || outcome === 'queued')
			expect(await chat.bindings().sendChiefMessage()).toBe(false);
		expect(send).toHaveBeenCalledOnce();
	}
);

test('MOCK refresh failure removes stale messages and revokes sending', async () => {
	const { chat, send, chiefMessages } = setup();
	await chat.read();
	chiefMessages.mockRejectedValueOnce(new Error('private'));
	expect(await chat.read()).toBe('no-answer');
	expect(chat.bindings().messages).toEqual([]);
	expect(await chat.bindings().sendChiefMessage()).toBe(false);
	expect(send).not.toHaveBeenCalled();
});

test('MOCK prevents parallel sends and preserves edits during delivery', async () => {
	const { chat, send } = setup();
	await chat.read();
	const { onDraftChange, sendChiefMessage } = chat.bindings();
	const pending = sendChiefMessage();
	expect(chat.delivery).toBe('sending');
	onDraftChange('Next draft');
	expect(await sendChiefMessage()).toBe(false);
	expect(await pending).toBe(true);
	expect(chat.bindings().draft).toBe('Next draft');
	expect(send).toHaveBeenCalledOnce();
});

test('MOCK late success cannot revive a thread after a newer unavailable read', async () => {
	const { chat, chiefMessages, send } = setup();
	const delayed = Promise.withResolvers<typeof ready>();
	chiefMessages.mockReturnValueOnce(delayed.promise).mockResolvedValueOnce({ state: 'update-app' });
	const stale = chat.read();
	expect(await chat.read()).toBe('update-app');
	delayed.resolve(ready);
	await stale;
	expect(chat.bindings().messages).toEqual([]);
	expect(await chat.bindings().sendChiefMessage()).toBe(false);
	expect(send).not.toHaveBeenCalled();
});

test('MOCK keeps invalid drafts local even after a successful empty read', async () => {
	const { chat, chiefMessages, send } = setup();
	chiefMessages.mockResolvedValueOnce({ ...ready, value: { ...ready.value, messages: [] } });
	expect(await chat.read()).toBe('ready');
	expect(chat.bindings().messages).toEqual([]);
	for (const draft of ['   ', 'x'.repeat(2001)]) {
		chat.bindings().onDraftChange(draft);
		expect(await chat.bindings().sendChiefMessage()).toBe(false);
		expect(chat.bindings().draft).toBe(draft);
	}
	expect(send).not.toHaveBeenCalled();
});

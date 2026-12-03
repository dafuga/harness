import { describe, expect, it, vi } from 'vitest';
import { TelegramAdapter } from '../../../src/adapters/agents-providers/TelegramAdapter';

const bot = { id: 1492, is_bot: true, username: 'harness_fixture_bot' };
const message = {
	message_id: 31,
	message_thread_id: 12,
	from: { id: 91, is_bot: false },
	chat: { id: -1000000012, type: 'supergroup' },
	text: '/agent@harness_fixture_bot Check the release notes',
	entities: [{ type: 'bot_command', offset: 0, length: 26 }]
};

function setup(updates: unknown[] = []) {
	const call = vi.fn(async (method: string, _body: object, _signal: AbortSignal) => {
		if (method === 'getMe') return bot;
		if (method === 'getUpdates') return updates;
		return { message_id: 50, chat: message.chat };
	});
	const adapter = new TelegramAdapter({
		installationId: 'fixture',
		botId: '1492',
		botUsername: bot.username,
		channels: [String(message.chat.id)],
		transport: { call },
		audit: async () => {}
	});
	return { adapter, call };
}

describe('TelegramAdapter', () => {
	it('routes addressed updates and drops other rooms, bots and ordinary group messages', async () => {
		const fixture = setup([
			{ update_id: 1, message: { ...message, text: 'Ordinary chatter', entities: [] } },
			{ update_id: 2, message: { ...message, chat: { id: -9999, type: 'group' } } },
			{ update_id: 3, message: { ...message, from: bot } },
			{ update_id: 4, message }
		]);
		const stop = new AbortController();
		const accept = vi.fn(async () => stop.abort());
		await fixture.adapter.subscribe(accept, stop.signal);
		expect(accept).toHaveBeenCalledExactlyOnceWith(
			{
				id: '4',
				channelId: '-1000000012',
				senderId: '91',
				messageId: '31',
				threadId: '12',
				text: 'Check the release notes'
			},
			stop.signal
		);
	});

	it('uses both the forum topic and the original message for an approved reply', async () => {
		const fixture = setup();
		const result = await fixture.adapter.send({
			channelId: '-1000000012',
			text: 'Ready.',
			threadId: '12',
			replyToMessageId: '31'
		});
		expect(result).toMatchObject({ status: 'sent', receipt: { messageId: '50' } });
		expect(fixture.call).toHaveBeenLastCalledWith(
			'sendMessage',
			{
				chat_id: -1000000012,
				text: 'Ready.',
				message_thread_id: 12,
				reply_parameters: { message_id: 31 }
			},
			expect.any(AbortSignal)
		);
	});

	it('refuses other groups and cannot interpret a dropped response as delivered', async () => {
		const fixture = setup();
		await expect(fixture.adapter.send({ channelId: '-99', text: 'Ready.' })).resolves.toMatchObject(
			{ status: 'refused', code: 'denied' }
		);
		expect(fixture.call).not.toHaveBeenCalled();
		fixture.call.mockResolvedValueOnce(bot).mockRejectedValueOnce(new Error('transport failure'));
		await expect(
			fixture.adapter.send({ channelId: '-1000000012', text: 'Ready.' })
		).resolves.toMatchObject({ status: 'unknown', code: 'delivery-unknown' });
	});
});

it('keeps an addressed reply unconfirmed when durable intake fails', async () => {
	const addressed = {
		...message,
		text: 'One follow-up',
		entities: [],
		reply_to_message: { from: bot }
	};
	const fixture = setup([{ update_id: 7, message: addressed }]);
	const error = vi.fn(async () => {
		throw new Error('private storage unavailable');
	});
	await expect(fixture.adapter.subscribe(error, new AbortController().signal)).rejects.toThrow(
		'Telegram subscription unavailable'
	);

	const stop = new AbortController();
	const accept = vi.fn(async () => stop.abort());
	await fixture.adapter.subscribe(accept, stop.signal);
	expect(accept).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			id: '7',
			text: 'One follow-up',
			threadId: '12'
		}),
		stop.signal
	);
	expect(
		fixture.call.mock.calls.filter(([method]) => method === 'getUpdates').map(([, body]) => body)
	).toEqual([
		{ offset: 0, timeout: 25, allowed_updates: ['message'] },
		{ offset: 0, timeout: 25, allowed_updates: ['message'] }
	]);
});

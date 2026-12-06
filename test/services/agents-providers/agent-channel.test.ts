import { expect, it, vi } from 'vitest';
import type { PlatformEvent } from '../../../src/core/agents-providers/platformAdapter.types';
import { AgentChannelService } from '../../../src/services/agents-providers/AgentChannelService';
import type {
	AgentChannelBinding,
	AgentChannelTurn
} from '../../../src/services/agents-providers/AgentChannelService.types';

const binding: AgentChannelBinding = {
	id: 'binding-1',
	revision: 1,
	platform: 'slack',
	installationId: 'work',
	channelId: 'C123',
	agentId: 'reviewer',
	account: 'Harness',
	senderIds: ['U123'],
	replyMode: 'review'
};
const event: PlatformEvent = {
	id: 'Ev123',
	channelId: 'C123',
	senderId: 'U123',
	messageId: '1796000000.000100',
	threadId: '1795999000.000100',
	text: 'Can you check the release notes?'
};

function setup(initial = binding) {
	let active: AgentChannelBinding | undefined = initial;
	const enqueue = vi.fn(async (_turn: AgentChannelTurn) => {});
	const draft = vi.fn(async () => {});
	const autoReply = vi.fn(async () => {});
	const answer = vi.fn(async () => 'The release notes are ready.');
	const now = vi.fn(() => Date.parse('2026-11-29T23:00:00Z'));
	const service = new AgentChannelService({
		findBinding: async () => active,
		enqueue,
		answer,
		draft,
		autoReply,
		now
	});
	const intake = (message = event, installationId = 'work') =>
		service.receive({ platform: 'slack', installationId }, message);
	return {
		service,
		enqueue,
		answer,
		draft,
		autoReply,
		now,
		intake,
		setBinding: (value?: AgentChannelBinding) => {
			active = value;
		}
	};
}

it('binds a retry-stable event key and isolated Slack thread to one agent', async () => {
	const fixture = setup();
	await fixture.intake();
	await fixture.intake();
	const turn = fixture.enqueue.mock.calls[0][0];
	expect(fixture.enqueue.mock.calls[1][0]).toEqual(turn);
	expect(turn).toMatchObject({ agentId: 'reviewer', threadId: event.threadId });
	expect(fixture.answer).not.toHaveBeenCalled();
	await expect(fixture.service.run(turn, new AbortController().signal)).resolves.toBe('drafted');
	expect(fixture.draft).toHaveBeenCalledWith(
		expect.objectContaining({
			id: turn.id,
			message: {
				channel: 'slack',
				account: 'Harness',
				to: ['C123'],
				cc: [],
				thread: { id: event.threadId, label: 'Channel reply' },
				body: 'The release notes are ready.'
			}
		})
	);
	expect(fixture.autoReply).not.toHaveBeenCalled();
});

it('rejects channels, installations and senders outside the owner binding', async () => {
	const fixture = setup();
	await fixture.intake({ ...event, channelId: 'C999' });
	await fixture.intake({ ...event, senderId: 'U999' });
	await fixture.intake(event, 'other');
	expect(fixture.enqueue).not.toHaveBeenCalled();
});

it('holds during overnight quiet hours and requires the same binding revision to reply', async () => {
	const quiet = { start: 22 * 60, end: 8 * 60, timeZone: 'Europe/Lisbon' };
	const fixture = setup({ ...binding, quiet });
	await fixture.intake();
	const turn = fixture.enqueue.mock.calls[0][0];
	const signal = new AbortController().signal;
	await expect(fixture.service.run(turn, signal)).resolves.toBe('held');
	expect(fixture.answer).not.toHaveBeenCalled();
	fixture.now.mockReturnValue(Date.parse('2026-11-30T08:00:00Z'));
	fixture.answer.mockImplementationOnce(async () => {
		fixture.setBinding({ ...binding, revision: 2, replyMode: 'auto' });
		return 'The release notes are ready.';
	});
	await expect(fixture.service.run(turn, signal)).resolves.toBe('revoked');
	expect(fixture.draft).not.toHaveBeenCalled();
	expect(fixture.autoReply).not.toHaveBeenCalled();
});

it('uses the original Slack message as the root and permits explicit auto-reply', async () => {
	const fixture = setup({ ...binding, replyMode: 'auto' });
	await fixture.intake({ ...event, threadId: undefined });
	const turn = fixture.enqueue.mock.calls[0][0];
	await expect(fixture.service.run(turn, new AbortController().signal)).resolves.toBe('auto-reply');
	expect(fixture.autoReply).toHaveBeenCalledWith(
		expect.objectContaining({
			message: expect.objectContaining({
				thread: { id: event.messageId, label: 'Channel reply' }
			})
		})
	);
	expect(fixture.draft).not.toHaveBeenCalled();
});

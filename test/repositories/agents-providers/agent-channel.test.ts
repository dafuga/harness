import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test } from 'vitest';
import { AgentChannelRepository } from '../../../src/repositories/agents-providers/AgentChannelRepository';
import type { AgentChannelTurn } from '../../../src/services/agents-providers/AgentChannelService.types';

const turn: AgentChannelTurn = {
	id: 'event-1',
	bindingId: 'binding',
	bindingRevision: 1,
	platform: 'slack',
	installationId: 'workspace',
	agentId: 'agent',
	conversationId: 'conversation',
	event: {
		id: 'E1',
		channelId: 'C1',
		senderId: 'U1',
		messageId: '123.456',
		text: 'Private question'
	}
};

function fixture() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	return { database, repository: new AgentChannelRepository(database) };
}

test('retains only the receipt after finishing and ignores duplicate provider deliveries', () => {
	const { database, repository } = fixture();
	repository.enqueue(turn, 1);
	repository.enqueue({ ...turn, event: { ...turn.event, text: 'Changed input' } }, 2);
	const reopened = new AgentChannelRepository(database);
	const claim = reopened.claim(2, 100)!;
	expect(claim.turn).toEqual(turn);
	expect(repository.claim(2, 100)).toBeUndefined();
	reopened.finish(claim, 'drafted');
	repository.enqueue(turn, 3);
	expect(repository.claim(3, 100)).toBeUndefined();
	expect(
		database.prepare('SELECT payload, answer, outcome FROM agent_channel_turns').get()
	).toEqual({ payload: null, answer: null, outcome: 'drafted' });
});

test('pins a conversation in order and recovers an expired automatic send as uncertain', () => {
	const { repository } = fixture();
	repository.enqueue(turn, 1);
	repository.enqueue({ ...turn, id: 'event-2' }, 2);
	const first = repository.claim(2, 100)!;
	expect(repository.reserveAuto(first)).toBe(true);
	expect(repository.reserveAuto(first)).toBe(false);
	expect(repository.claim(3, 100)).toBeUndefined();
	const resumed = repository.claim(102, 100)!;
	expect(resumed.turn.id).toBe(turn.id);
	expect(repository.reserveAuto(resumed)).toBe(false);
	expect(repository.saveAnswer(first, 'Expired result')).toBe(false);
	repository.finish(resumed, 'auto-reply');
	expect(repository.delivery(turn.id)).toBe('unconfirmed');
	expect(repository.claim(103, 100)?.turn.id).toBe('event-2');
});

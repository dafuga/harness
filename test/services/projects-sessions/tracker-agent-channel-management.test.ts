import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test } from 'vitest';
import { agentChannelManagement } from '../../../src/services/projects-sessions/tracker-native-runtime-service/agent-channel-management/agentChannelManagement';

const binding = {
	id: 'release-room',
	revision: 1,
	platform: 'slack',
	installationId: 'work',
	channelId: 'C12345678',
	agentId: 'helper',
	account: 'Fixture',
	senderIds: ['U12345678'],
	replyMode: 'review'
} as const;
const room = {
	binding,
	name: 'Release room',
	installation: 'Work Slack',
	agentIds: ['helper', 'reviewer'],
	initiallyConnected: true
};
const query = { platform: 'slack', installationId: 'work', channelId: binding.channelId } as const;

function setup() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const open = () => agentChannelManagement(database, [room], true);
	return { open, management: open() };
}

test('lists safe room labels, restricts assignment and persists revisioned owner changes', async () => {
	const { management, open } = setup();
	const original = management.list('helper').rooms[0];
	expect(management.list('helper')).toEqual({
		mock: true,
		rooms: [
			{
				id: 'release-room',
				revision: original.revision,
				platform: 'slack',
				installation: 'Work Slack',
				name: 'Release room',
				state: 'connected'
			}
		]
	});
	expect(management.list('stranger').rooms).toEqual([]);
	expect(() =>
		management.change('stranger', { roomId: room.binding.id, revision: original.revision }, true)
	).toThrow('Channel not available to this agent');
	management.change('helper', { roomId: room.binding.id, revision: original.revision }, false);
	const available = open().list('reviewer').rooms[0];
	expect(available.state).toBe('available');
	expect(() =>
		management.change('helper', { roomId: room.binding.id, revision: original.revision }, true)
	).toThrow('Channel assignment changed');
	management.change('reviewer', { roomId: room.binding.id, revision: available.revision }, true);
	expect(open().binding(query)).toMatchObject({ agentId: 'reviewer', replyMode: 'review' });
	expect(open().binding(query)?.id).not.toBe(binding.id);
});

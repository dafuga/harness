// @harness-uid u_xzyns7vjd2
import { AgentChannelRoomChangedError } from './AgentChannelRoomChangedError';
import { AgentChannelSetupUnavailableError } from './AgentChannelSetupUnavailableError';
import type { AgentChannelChoice, AgentChannelChoices } from './agentChannelSetup.types';

export async function readAgentChannels(agentId: string, signal: AbortSignal) {
	return requestAgentChannels({ action: 'agent-channel-list', agentId }, signal);
}

export async function changeAgentChannel(
	agentId: string,
	room: AgentChannelChoice,
	connect: boolean
) {
	const action = connect ? 'agent-channel-connect' : 'agent-channel-disconnect';
	return requestAgentChannels({ action, agentId, roomId: room.id, revision: room.revision });
}

async function requestAgentChannels(
	body: object,
	signal?: AbortSignal
): Promise<AgentChannelChoices> {
	const response = await fetch('/api/outgoing-drafts', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
		signal
	});
	if (response.status === 409)
		throw new AgentChannelRoomChangedError(
			'The room assignment changed. Close and reopen to refresh.'
		);
	if (!response.ok) throw new AgentChannelSetupUnavailableError('Channel setup is unavailable.');
	return (await response.json()) as AgentChannelChoices;
}

// @harness-uid u_l7opkd2o33
import { z } from 'zod';
import { trackerItemError } from '../../../../utils/projects-sessions/trackerItemError';
import type { AgentChannelManagement } from './agentChannelManagement.types';
import type { AgentChannelOwnerInput } from './agentChannelOwnerRequest.types';

const agentId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/u);
const change = { agentId, roomId: agentId, revision: z.string().min(1).max(64) };
const actions = z.discriminatedUnion('action', [
	z.strictObject({ action: z.literal('agent-channel-list'), agentId }),
	z.strictObject({ action: z.literal('agent-channel-connect'), ...change }),
	z.strictObject({ action: z.literal('agent-channel-disconnect'), ...change })
]);

export function agentChannelOwnerRequest(
	input: AgentChannelOwnerInput,
	channels?: AgentChannelManagement
) {
	if (
		!input ||
		typeof input !== 'object' ||
		!('action' in input) ||
		typeof input.action !== 'string' ||
		!input.action.startsWith('agent-channel-')
	)
		return undefined;
	const parsed = actions.safeParse(input);
	if (!parsed.success) throw trackerItemError('Invalid channel request');
	if (!channels) throw trackerItemError('Agent channel setup unavailable', 404);
	const command = parsed.data;
	if (command.action === 'agent-channel-list') return channels.list(command.agentId);
	return channels.change(command.agentId, command, command.action === 'agent-channel-connect');
}

import type {
	TrackerChannelReplyOrigin,
	TrackerOutgoingMessage
} from '../../../repositories/projects-sessions/TrackerOutgoingDraftRepository.types';
import type { AgentChannelBinding } from '../AgentChannelService.types';
import type { TrackerOutgoingDraftService } from '../../projects-sessions/TrackerOutgoingDraftService';
import type { AgentChannelDraftPublisher } from '../AgentChannelHostService.types';
import type { TrackerOutgoingSender } from '../../projects-sessions/TrackerOutgoingDraftService.types';
import type {
	AgentChannelHostPorts,
	AgentChannelHostOptions
} from '../AgentChannelHostService.types';

/** The host chooses the task mapping and owns this path. The agent only supplies reply text. */
export function trackerAgentChannelDraft(
	service: Pick<TrackerOutgoingDraftService, 'create'>,
	itemForAgent: (agentId: string) => Promise<string>
): AgentChannelDraftPublisher {
	return async (reply) => {
		service.create(
			{ id: reply.draftId, itemId: await itemForAgent(reply.agentId), message: reply.message },
			{ kind: 'agent', by: reply.agentId },
			{
				bindingId: reply.bindingId,
				bindingRevision: reply.bindingRevision,
				installationId: reply.installationId,
				agentId: reply.agentId,
				senderId: reply.senderId,
				providerMessageId: reply.originMessageId
			}
		);
	};
}

export function sendTrackerAgentChannelDraft(
	ports: Pick<AgentChannelHostPorts, 'adapter'> & Pick<AgentChannelHostOptions, 'findBinding'>
): TrackerOutgoingSender {
	return async (message) => {
		const { channelReply: origin, channel: platform, to, body, thread } = message;
		if (!origin || (platform !== 'slack' && platform !== 'telegram')) return { kind: 'failed' };
		const source = { platform, installationId: origin.installationId } as const;
		const binding = await ports.findBinding({ ...source, channelId: to[0] });
		if (!binding || !sameChannelBinding(binding, origin, message)) return { kind: 'failed' };
		const result = await ports.adapter(source).send({
			channelId: binding.channelId,
			text: body,
			threadId: thread?.id,
			...(platform === 'telegram' && { replyToMessageId: origin.providerMessageId })
		});
		if (result.status === 'sent')
			return { kind: 'sent', receipt: { reference: result.receipt.messageId } };
		return { kind: result.status === 'unknown' ? 'unconfirmed' : 'failed' };
	};
}

function sameChannelBinding(
	binding: AgentChannelBinding,
	origin: TrackerChannelReplyOrigin,
	message: TrackerOutgoingMessage
): boolean {
	return (
		binding.id === origin.bindingId &&
		binding.revision === origin.bindingRevision &&
		binding.platform === message.channel &&
		binding.installationId === origin.installationId &&
		binding.channelId === message.to[0] &&
		binding.account === message.account &&
		binding.agentId === origin.agentId &&
		binding.senderIds.includes(origin.senderId)
	);
}

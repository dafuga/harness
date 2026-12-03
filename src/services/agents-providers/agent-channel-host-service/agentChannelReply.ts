// @harness-uid u_fx67xm33xg
import type { PlatformMessage } from '../../../core/agents-providers/platformAdapter.types';
import type { AgentChannelReply } from '../AgentChannelService.types';

/** Turn hashes map to stable UUIDs for Tracker's idempotent draft creation. */
export function draftId(id: string): string {
	return `${id.slice(0, 8)}-${id.slice(8, 12)}-8${id.slice(13, 16)}-8${id.slice(17, 20)}-${id.slice(20, 32)}`;
}

export function replyMessage(
	reply: Pick<AgentChannelReply, 'message' | 'originMessageId'>
): PlatformMessage {
	const { message, originMessageId } = reply;
	return {
		channelId: message.to[0],
		text: message.channel === 'slack' ? slackReplyText(message.body) : message.body,
		threadId: message.thread?.id,
		...(message.channel === 'telegram' && { replyToMessageId: originMessageId })
	};
}

function slackReplyText(text: string): string {
	// Escape Slack's control characters so generated text cannot trigger Slack mentions.
	return text.replace(/[&<>]/gu, (character) => {
		if (character === '&') return '&amp;';
		return character === '<' ? '&lt;' : '&gt;';
	});
}

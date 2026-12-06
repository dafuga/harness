// @harness-uid u_ywjlop2os6
import { createHash } from 'node:crypto';
import type { PlatformEvent } from '../../core/agents-providers/platformAdapter.types';
import { redactSecrets } from '../../utils/agents-providers/redactSecrets';
import type {
	AgentChannelOptions,
	AgentChannelReply,
	AgentChannelSource,
	AgentChannelTurn
} from './AgentChannelService.types';
import { channelIsQuiet, matchingChannel } from './agent-channel-service/channelPolicy';

export class AgentChannelService {
	constructor(private readonly options: AgentChannelOptions) {}

	async receive(source: AgentChannelSource, event: PlatformEvent): Promise<void> {
		const { platform, installationId } = source;
		const binding = await this.options.findBinding({
			platform,
			installationId,
			channelId: event.channelId
		});
		if (!matchingChannel(binding, source, event) || !event.text.trim()) return;
		const threadId =
			source.platform === 'slack' ? (event.threadId ?? event.messageId) : event.threadId;
		const key = [platform, installationId];
		await this.options.enqueue({
			platform,
			installationId,
			id: hash([...key, event.id]),
			bindingId: binding.id,
			bindingRevision: binding.revision,
			agentId: binding.agentId,
			conversationId: hash([
				...key,
				binding.id,
				binding.agentId,
				binding.channelId,
				threadId ?? ''
			]),
			event: { ...event, text: redactSecrets(event.text).slice(0, 4000) },
			threadId
		});
	}

	async run(turn: AgentChannelTurn, signal: AbortSignal) {
		signal.throwIfAborted();
		const binding = await this.current(turn);
		if (!binding) return 'revoked';
		if (channelIsQuiet(binding.quiet, this.options.now())) return 'held';

		const text = redactSecrets(await this.options.answer(turn, signal))
			.trim()
			.slice(0, 3500);
		signal.throwIfAborted();
		const current = await this.current(turn);
		if (!current) return 'revoked';
		if (channelIsQuiet(current.quiet, this.options.now())) return 'held';
		if (!text) return 'empty';

		const reply = channelReply(turn, current.account, text);
		if (current.replyMode === 'auto') {
			await this.options.autoReply(reply);
			return 'auto-reply';
		}
		await this.options.draft(reply);
		return 'drafted';
	}

	private async current(turn: AgentChannelTurn) {
		const binding = await this.options.findBinding({
			platform: turn.platform,
			installationId: turn.installationId,
			channelId: turn.event.channelId
		});
		if (!matchingChannel(binding, turn, turn.event)) return undefined;
		if (binding.id !== turn.bindingId || binding.revision !== turn.bindingRevision)
			return undefined;
		return binding.agentId === turn.agentId ? binding : undefined;
	}
}

function channelReply(turn: AgentChannelTurn, account: string, body: string): AgentChannelReply {
	return {
		id: turn.id,
		platform: turn.platform,
		installationId: turn.installationId,
		agentId: turn.agentId,
		senderId: turn.event.senderId,
		bindingId: turn.bindingId,
		bindingRevision: turn.bindingRevision,
		originMessageId: turn.event.messageId,
		message: {
			channel: turn.platform,
			account,
			to: [turn.event.channelId],
			cc: [],
			thread: turn.threadId ? { id: turn.threadId, label: 'Channel reply' } : undefined,
			body
		}
	};
}

function hash(parts: string[]): string {
	return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

export type * from './AgentChannelService.types';

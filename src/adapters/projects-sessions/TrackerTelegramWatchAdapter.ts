// @harness-uid u_qrz4qfkujb
import type { TrackerWatch } from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import { redactInboundWatchSummary } from '../../utils/projects-sessions/redactInboundWatchSummary';
import { matchesInboundWatch } from './MockInboundWatchAdapter';
import type {
	InboundWatchAdapter,
	InboundWatchEvent,
	InboundWatchMatch,
	InboundWatchPollResult
} from './MockInboundWatchAdapter.types';
import type {
	TelegramWatchMessage,
	TrackerTelegramWatchAdapterConfig
} from './TrackerTelegramWatchAdapter.types';

function activeChats(watches: readonly TrackerWatch[], account: string) {
	const chats = new Map<string, TrackerWatch[]>();
	for (const watch of watches) {
		if (watch.state !== 'active' || watch.channel !== 'telegram' || watch.account !== account)
			continue;
		const chatId = watch.criteria.chatId;
		if (!chatId || !/^-?[1-9]\d*$/.test(chatId)) continue;
		const group = chats.get(chatId) ?? [];
		group.push(watch);
		chats.set(chatId, group);
	}
	return chats;
}

function pollFailure(message: string, retryable: boolean): InboundWatchPollResult {
	return { events: [], cursors: {}, error: { retryable, message } };
}

function watermark(watch: TrackerWatch): number {
	const value = Number(watch.cursor);
	return Number.isSafeInteger(value) && value >= 0 ? value : NaN;
}

function matchReply(
	watch: TrackerWatch,
	message: TelegramWatchMessage
): InboundWatchMatch | undefined {
	if (watch.criteria.sender && watch.criteria.sender !== message.senderId) return undefined;
	const event: InboundWatchEvent = {
		channel: 'telegram',
		account: watch.account,
		chatId: message.chatId,
		externalEventId: `telegram:${message.chatId}:${message.messageId}`,
		threadId: message.replyToMessageId?.toString(),
		sender: message.senderId,
		receivedAt: message.receivedAt,
		body: message.text
	};
	if (!matchesInboundWatch(watch, event)) return undefined;
	const redacted = redactInboundWatchSummary(event);
	return { watchId: watch.id, event: { ...event, body: redacted.snippet }, redacted };
}

/** Read non-consuming chat history under TrackerWatchPollService's exclusive lease.
 * Criteria threadId is the exact reply_to_message_id and sender is a numeric sender ID. */
export class TrackerTelegramWatchAdapter implements InboundWatchAdapter {
	readonly channel = 'telegram' as const;

	constructor(private readonly config: TrackerTelegramWatchAdapterConfig) {}

	async poll(
		watches: readonly TrackerWatch[],
		signal?: AbortSignal
	): Promise<InboundWatchPollResult> {
		signal?.throwIfAborted();
		const result: InboundWatchPollResult = { events: [], cursors: {} };
		const { account, selfId } = this.config;
		if (!account.trim() || !/^[1-9]\d*$/.test(selfId)) return result;
		try {
			for (const [chatId, group] of activeChats(watches, account)) {
				const request = {
					account,
					chatId,
					afterMessageId: Math.min(...group.map(watermark)),
					sinceMs: Math.min(...group.map((w) => w.createdAt))
				};
				if (Number.isNaN(request.afterMessageId)) {
					return pollFailure('Invalid Telegram cursor', false);
				}
				const history = await this.config.readHistory(request, signal);
				signal?.throwIfAborted();
				const ordered = history
					.filter((m) => m.chatId === chatId)
					.sort((a, b) => a.messageId - b.messageId);
				for (const watch of group) this.collect(watch, ordered, result);
			}
			return result;
		} catch {
			signal?.throwIfAborted();
			return pollFailure('Telegram history unavailable', true);
		}
	}

	private collect(
		watch: TrackerWatch,
		history: TelegramWatchMessage[],
		result: InboundWatchPollResult
	): void {
		const after = watermark(watch);
		let latest = after;
		for (const message of history) {
			if (!Number.isSafeInteger(message.messageId) || message.messageId <= latest) continue;
			latest = message.messageId;
			if (message.outgoing || message.senderId === this.config.selfId) continue;
			if (!/^-?[1-9]\d*$/.test(message.senderId) || message.receivedAt < watch.createdAt) continue;
			const match = matchReply(watch, message);
			if (match) result.events.push(match);
		}
		if (latest > after) result.cursors[watch.id] = String(latest);
	}
}

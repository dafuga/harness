// @harness-uid u_wd7clkcbnk
import type { TrackerWatch } from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import type {
	InboundWatchRedactionResult,
	TrackerWatchChannel
} from '../../utils/projects-sessions/redactInboundWatchSummary.types';

export interface InboundWatchEvent {
	externalEventId: string;
	channel: TrackerWatchChannel;
	account?: string;
	accountLabel?: string;
	threadId?: string;
	sender: string;
	subject?: string;
	repo?: string;
	issueNumber?: number;
	channelId?: string;
	threadTs?: string;
	chatId?: string;
	body: string;
	receivedAt: number;
	outbound?: boolean;
	draft?: boolean;
}

export interface InboundWatchMatch {
	watchId: string;
	event: InboundWatchEvent;
	redacted: InboundWatchRedactionResult;
}

export interface InboundWatchPollResult {
	events: InboundWatchMatch[];
	cursors: Record<string, string>;
	retryAfterMs?: number;
	error?: { retryable: boolean; message: string };
}

export interface InboundWatchAdapter {
	readonly channel: TrackerWatchChannel;
	readonly account?: string;
	readonly label?: string;
	poll(watches: readonly TrackerWatch[], signal?: AbortSignal): Promise<InboundWatchPollResult>;
}

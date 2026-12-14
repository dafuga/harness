// @harness-uid u_czg2fbhok3
import type {
	TrackerWatch,
	TrackerWatchCriteria
} from '../../repositories/projects-sessions/TrackerWatchRepository.types';
import type { TrackerWatchChannel } from '../../utils/projects-sessions/redactInboundWatchSummary.types';

export interface TrackerWatchAddInput {
	itemId: string;
	channel: TrackerWatchChannel;
	account?: string;
	criteria: TrackerWatchCriteria;
	unblockOnReply?: boolean;
	oneShot?: boolean;
}

export interface TrackerWatchServiceOptions {
	now?: () => number;
	createId?: () => string;
	/** Runs inside the receipt transaction for the private Gmail poller only. */
	queueReply?: (watch: TrackerWatch, messageId: string) => void;
}

export interface TrackerWatchApplyResult {
	matched: boolean;
	duplicate: boolean;
	unblocked: boolean;
	summary?: string;
	watch?: TrackerWatch;
	reason?: string;
}

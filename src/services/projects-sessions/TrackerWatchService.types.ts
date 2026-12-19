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

export interface TrackerWatchAccountSummary {
	channel: TrackerWatchChannel;
	account: string;
	label?: string;
}

export interface TrackerWatchServiceOptions {
	now?: () => number;
	createId?: () => string;
	accounts?: readonly TrackerWatchAccountSummary[];
}

export interface TrackerWatchApplyResult {
	matched: boolean;
	duplicate: boolean;
	unblocked: boolean;
	summary?: string;
	watch?: TrackerWatch;
	reason?: string;
}

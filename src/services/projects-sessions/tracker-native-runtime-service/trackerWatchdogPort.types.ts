// @harness-uid u_bl6xl2h4a3
import type {
	TrackerAddressedCli,
	TrackerTmuxClose,
	TrackerTmuxNudge,
	TrackerTmuxNudgeResult
} from '../../../adapters/projects-sessions/TrackerTmuxAdapter.types';
import type { TrackerTmuxWindow } from '../../../utils/projects-sessions/trackerSessionNames.types';
import type { WatchdogPane } from '../WatchdogPaneService.types';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

export interface TrackerWatchdogPort {
	/** Maximum batch size supported by a destination with a bounded composer. */
	batchLimit?: number;
	/** Select a prefix of the ranked queue that fits the destination. */
	selectBatch?(alerts: readonly TrackerWatchdogAlert[]): readonly TrackerWatchdogAlert[];
	peers?(signal: AbortSignal): Promise<TrackerWatchdogAlert[] | undefined>;
	close?(input: TrackerTmuxClose, signal: AbortSignal): Promise<boolean>;
	inventory?(signal: AbortSignal): Promise<WatchdogPane[]>;
	/** Session/window names for hand-launched ownership evidence; absent means unknown. */
	windows?(signal: AbortSignal): Promise<readonly TrackerTmuxWindow[]>;
	recoverIdleDraft?(pane: WatchdogPane, signal: AbortSignal): Promise<boolean>;
	scan(signal: AbortSignal): Promise<WatchdogPane[] | null>;
	nudge(
		input: TrackerTmuxNudge & { id: string; itemId: string },
		signal: AbortSignal
	): Promise<boolean>;
	receipts?(
		alerts: readonly TrackerWatchdogAlert[],
		signal: AbortSignal
	): Promise<ReadonlySet<string>>;
	/** True only with proof of delivery. `backlog` says more alerts wait behind this batch. */
	send(
		alerts: readonly TrackerWatchdogAlert[],
		signal: AbortSignal,
		queue?: { backlog: boolean; stillCurrent?: () => boolean }
	): Promise<boolean>;
	/** Deliver an addressed message through the named session's composer, including during a turn. */
	deliver?(
		input: {
			session: string;
			message: string;
			observeOnly?: boolean;
			waitForIdle?: boolean;
			expected?: { startedAt: number; cli: TrackerAddressedCli; key?: string };
		},
		signal: AbortSignal
	): Promise<TrackerTmuxNudgeResult | 'missing'>;
}

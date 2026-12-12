// @harness-uid u_rciiub5ibz
import type { PlatformAdapter } from '../../core/agents-providers/platformAdapter.types';
import type { SlackHistoryAdapter } from '../agents-providers/SlackHistoryAdapter';

export interface TrackerSlackWatchAdapterConfig {
	/** Only watches explicitly bound to this workspace and allowlist are eligible. */
	workspaceId: string;
	channels: readonly string[];
	selfUserIds: readonly string[];
	/** The binding must signal readiness after every socket opens, including internal reconnects. */
	platform(connected: () => Promise<void>): Pick<PlatformAdapter, 'identity' | 'subscribe'>;
	/** Bound to the same workspace. identity() verifies the history reader's installation. */
	history: Pick<SlackHistoryAdapter, 'identity' | 'replies'>;
	/** Request a leased TrackerWatchPollService run. No timer or provider polling. */
	wake(): void | Promise<unknown>;
}

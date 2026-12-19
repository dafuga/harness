// @harness-uid u_bl6xl2h4a3
import type { TrackerLocalApiOptions } from '../TrackerLocalApiService.types';

export type TrackerRetroLaunch = Pick<TrackerLocalApiOptions, 'planLaunch' | 'validateModel'>;

export interface TrackerStallEvent {
	kind: 'blocked' | 'failed' | 'abandoned' | 'timed_out' | 'idle' | 'overdue';
	reason: string;
	identity: string;
	/** The run ended in an intentional feedback hold, captured when it finished. */
	awaitingAnswer?: boolean;
}

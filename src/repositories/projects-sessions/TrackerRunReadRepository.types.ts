// @harness-uid u_lahmutfc24
import type { TrackerRunRow } from '../../utils/agents-providers/trackerRunReport.types';

export interface TrackerRunFilters {
	itemId?: string;
	limit?: string | number;
	includeActive?: boolean;
}

export interface TrackerListedRun extends TrackerRunRow {
	queued_at: number | null;
	resumed_at?: number | null;
	activity_at?: number | null;
	observed_at?: number | null;
	failure_reason?: string | null;
	tmux?: string | null;
	source_repo?: string | null;
	launch_target?: string | null;
	cloud_session_id?: string | null;
	cloud_url?: string | null;
}

export type TrackerRunTable = 'runs' | 'remote_runs';

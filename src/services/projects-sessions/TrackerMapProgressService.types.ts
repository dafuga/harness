// @harness-uid u_e3uynurcpc
import type { TrackerMapLink } from '../../utils/projects-sessions/trackerMapLink.types';

/** One sub-issue of a map, as GitHub's `issues/<n>/sub_issues` lists it. */
export interface TrackerGithubMapTicket {
	number: number;
	state: 'open' | 'closed';
	state_reason?: string | null;
	assignees?: readonly { login: string }[] | null;
	issue_dependencies_summary?: { blocked_by: number } | null;
}

/** Reads every ticket of one map in a single GitHub request (all pages). */
export type TrackerMapTicketReader = (
	map: Readonly<TrackerMapLink>,
	signal: AbortSignal
) => Promise<readonly TrackerGithubMapTicket[]>;

export interface TrackerMapProgressDependencies {
	readTickets: TrackerMapTicketReader;
	/** False when this node does not own GitHub polling or polling is manual. */
	active: () => boolean;
	now?: () => number;
	/** Per-item poll spacing; defaults to two minutes. */
	intervalMs?: number;
}

export interface TrackerMapPollResult {
	polled: number;
	failed: number;
}

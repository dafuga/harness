// @harness-uid u_wlip653voz
import type { TrackerAdapterIntakeContext } from '../TrackerAdapterPollService.types';

export type LinkRow = NonNullable<ReturnType<TrackerAdapterIntakeContext['repository']['link']>>;

export interface TrackerWayfinderTicket {
	id: number;
	number: number;
	title: string;
	state: 'open' | 'closed';
	body?: string;
	labels: { name: string }[];
	assignees: { login: string }[];
	html_url: string;
	updated_at: string;
	closed_at?: string;
	/** GitHub counts only blockers that are still open in `blocked_by`. */
	issue_dependencies_summary?: { blocked_by: number };
}

export interface TrackerWayfinderMap {
	number: number;
	title: string;
	body?: string;
	html_url: string;
	tickets: TrackerWayfinderTicket[];
}

export interface TrackerWayfinderPlan {
	/** `launch` is agent work, `chief` needs a human in the loop, `held` waits for the map or rules. */
	route: 'launch' | 'chief' | 'held';
	reason?: string;
	model?: string;
	grilling?: boolean;
	chain?: string;
	whereToLook?: string;
}

export interface TrackerWayfinderItemState {
	id: string;
	status: string | null;
	deleted: number;
	start: string | null;
	due: string | null;
	auto: string | null;
	schedule_off: string | null;
	owner: string | null;
}

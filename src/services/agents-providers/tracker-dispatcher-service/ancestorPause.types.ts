// @harness-uid u_rzpjc6wqqy
export type TrackerAncestorFields = {
	status: string | null;
	blocked_reason: string | null;
	parked_until: string | null;
	schedule_never?: string | null;
	clocks: string;
};

export type TrackerAncestorPause = {
	state: 'paused' | 'parked' | 'set to never auto-launch';
	/** Journal time of the field that stopped the ancestor. */
	since: number;
};

export type TrackerAncestorRow = TrackerAncestorFields & {
	id: string;
	parent: string | null;
	deleted: number | null;
};

/** A paused, parked or never-auto-launch ancestor of the item. */
export interface TrackerAncestorHold {
	reason: string;
	/** The ancestor stopped after the item's current launch request. */
	sinceLaunch: boolean;
	/** The skip is already recorded on the item. */
	noted: boolean;
}

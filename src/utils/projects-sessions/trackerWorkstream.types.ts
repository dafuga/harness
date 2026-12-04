// @harness-uid u_dv4lnm54rz
export type TrackerWorkstreamDefer = { reason: string; review_at: string };

export type TrackerWorkstreamStep = {
	id: string;
	action: string;
	optional?: boolean;
	defer?: TrackerWorkstreamDefer;
};

export type TrackerWorkstream = { review_at: string; dependencies: TrackerWorkstreamStep[] };

export type TrackerWorkstreamEvidence = { id: string; at: number; text: string };

export type TrackerUrgentWorkstream = {
	id: string;
	title: string;
	owner: string;
	review_at: string;
	stalled_since: number;
	blocker: { id: string; at: number; reason: string } | null;
	next: { id: string; owner: string; action: string };
	evidence: TrackerWorkstreamEvidence;
	holds: (TrackerWorkstreamDefer & { id: string; overdue: boolean })[];
};

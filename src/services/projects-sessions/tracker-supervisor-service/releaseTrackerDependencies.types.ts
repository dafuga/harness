// @harness-uid u_46eur7qage
export interface TrackerDependencyBlock {
	id: string;
	blocked_reason: string;
	kind: string | null;
	every: string | null;
	schedule_never: number;
	auto: string | null;
	launch_target: string | null;
	computer: string | null;
}

export interface TrackerDependencyMatch {
	id: string;
	status: string;
}

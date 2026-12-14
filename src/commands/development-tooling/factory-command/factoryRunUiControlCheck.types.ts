export type DeadControlFinding = {
	tag: 'button' | 'a';
	label: string;
	selector: string;
	reason: string;
};

export type InteractiveControlCheckResult = {
	checked: number;
	deadControls: DeadControlFinding[];
	durationMs: number;
};

export type VerifyInteractiveControlsOptions = {
	rootSelector?: string;
	part?: string;
	reloadUrl?: string;
	maxControls?: number;
	settleMs?: number;
};

export type ControlDescriptor = {
	index: number;
	tag: 'button' | 'a';
	label: string;
	selector: string;
	href: string;
};

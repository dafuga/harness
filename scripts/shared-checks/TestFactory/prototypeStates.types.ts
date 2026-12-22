export interface PrototypeGap {
	/** not-in-prototype: still to be drawn. not-applicable: makes no sense here, with a reason. */
	kind: 'not-in-prototype' | 'not-applicable';
	reason: string;
	/** The state had its own picture on the commit it is compared with, so it is no gap. */
	lost?: boolean;
}
/** States the approved plan names, by part. A reason is required for "not applicable". */
export interface PlannedStates {
	notInPrototype?: Record<string, string[]>;
	notApplicable?: Record<string, Record<string, string>>;
}
export interface PageReport {
	page: string;
	/** True only when every state of the page and its parts was measured, passes and is drawn. */
	finished: boolean;
	notInPrototype: string[];
	notApplicable: string[];
	failing: string[];
	notMeasured: number;
}

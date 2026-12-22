export interface UnitScore {
	id: string;
	host: string;
	match?: number;
	designPassed?: boolean;
	error?: string;
}
export interface GateResult {
	passed: boolean;
	/** Failures this change caused, including targeted parts below their design target. */
	blocking: GateFinding[];
	/** Failures that are the same on the base commit. */
	known: GateFinding[];
	/** States without a picture of their own. Never passed, never blocking, always listed. */
	notInPrototype: GateFinding[];
	notApplicable: GateFinding[];
}
export interface GateFinding {
	id: string;
	reason: string;
	match?: number;
	baseMatch?: number;
}

export type Units = { unit: string; ms: number; reused: boolean; host?: string }[];

export interface TimedRun {
	kind: string;
	what: string;
	item?: string;
	/** A mock run says nothing about real times. */
	mock?: boolean;
}

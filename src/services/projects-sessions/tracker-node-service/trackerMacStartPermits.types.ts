import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';

export type Link = NonNullable<TrackerNativeRuntimeOptions['links']>[number];

export type LeaseTerm = {
	grants: ReadonlyMap<string, number>;
	signal: AbortSignal;
	valid: () => boolean;
};

export type TrackerStartRecordOutcome =
	| { status: 'allowed'; generation: number; result: string }
	| { status: 'duplicate'; generation: number; recordedBy: string }
	| { status: 'denied'; reason: string };

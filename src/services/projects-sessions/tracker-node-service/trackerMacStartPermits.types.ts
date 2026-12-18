import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';

export type Link = NonNullable<TrackerNativeRuntimeOptions['links']>[number];

export type LeaseTerm = {
	grants: ReadonlyMap<string, number>;
	signal: AbortSignal;
	valid: () => boolean;
};

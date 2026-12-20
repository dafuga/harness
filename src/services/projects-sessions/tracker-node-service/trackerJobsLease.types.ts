import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';

export type Link = NonNullable<TrackerNativeRuntimeOptions['links']>[number];

export type Term = {
	grants: ReadonlyMap<string, number>;
	signal: AbortSignal;
	abort: () => void;
	valid: () => boolean;
	renew: (until: number) => void;
};

export type Grant = { job: string; generation: number; expiresAt: number };

// @harness-uid u_fn4ts4sn3r
import type { MARKERS } from './callRowValues';

export type MarkerKind = (typeof MARKERS)[number];

export interface ValueContext {
	fake(name: string): unknown;
	/** A prepared value by name, then a dotted property path into it. */
	ref(path: string): unknown;
}

export type Comparison = { equal: true } | { equal: false; unstatable: string | null };

export type MarkerVisitor = (kind: MarkerKind, raw: unknown) => void;

/** Objects on the walk from the root to the value being checked, for circular-reference detection. */
export type UnstatablePath = Set<object>;

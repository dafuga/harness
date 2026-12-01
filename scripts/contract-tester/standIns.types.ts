import type { ShadowVerdict } from './shadowTypes';

export type StandInHow = 'returns' | 'resolves' | 'rejects' | 'pending';

/** A function placed at `path`; nested `functions` are placed on each returned or resolved value. */
export interface StandInFunction {
	path: string;
	how: StandInHow;
	value?: unknown;
	functions?: StandInFunction[];
}

/** A prop made by calling a real export, then assigning `assign` onto the result. */
export interface BuiltProp {
	path: string;
	file: string;
	export: string;
	args: unknown[];
	assign: Record<string, unknown>;
}

/** Replaces one module file for one render or mount: imports of it get only these exports. */
export interface ModuleStandIn {
	file: string;
	exports: Record<string, unknown>;
	functions: StandInFunction[];
}

/** Stand-ins of a node render row after validation; `file` values are absolute paths. */
export interface SsrStandIns {
	functions: StandInFunction[];
	builds: BuiltProp[];
	modules: ModuleStandIn[];
}

/** Why a row's stand-in data cannot be used; the reason names the field. */
export interface StandInFault {
	verdict: ShadowVerdict;
	reason: string;
}

/** What the file checks need to know about the row under test. */
export interface StandInOwner {
	root: string;
	unitId: string;
	owned: string[] | undefined;
	/** Absolute path of the component the row renders or mounts. */
	component: string;
}

export type Placed = Record<string, unknown>;

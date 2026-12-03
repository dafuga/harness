// @harness-uid u_kw7hf3onif
/** What a change build does with one planned part. */
export type PartAction = 'keep' | 'edit' | 'new' | 'replace';

/** An existing user of a shared unit, as the change plan lists it with its test files. */
export interface PlanUser {
	unit: string;
	source?: string;
	tests: string[];
}

/** What a change plan adds to a row that names an existing unit. */
export interface PlanChange {
	/** Registry id of the existing unit the row keeps, adapts or replaces. */
	unit?: string;
	/** That unit's source file; a row with a source makes the plan a change plan. */
	source?: string;
	contract?: string;
	/** One line on why the row has its decision. */
	reason?: string;
	/** The unit's own existing test files; the build looks them up when the plan gives none. */
	tests?: string[];
	/** The crop of the part in the design the page was built from. */
	previousImage?: string | null;
	/** Every existing user of an adapted shared unit. */
	users?: PlanUser[];
	/** The additive form of a shared change, in the plan's words. */
	compatible?: string;
	/** For a new variant: the shared unit it stands beside, and the name it is built under. */
	variantOf?: string;
	variant?: string;
}

/** One decision of a saved change plan, as `harness plan page` writes it in `result.change.rows`. */
export interface PlanChangeRow {
	/** The name of the planned part; a row for a unit the design no longer shows names no part. */
	part: string;
	action: string;
	unit?: string | null;
	source?: string | null;
	contract?: string | null;
	reason?: string | null;
	tests?: string[] | null;
	users?: PlanUser[] | null;
	compatibility?: { statement: string } | null;
	variantOf?: string | null;
	variant?: string | null;
}

export type ChangeGroup = 'existing' | 'users' | 'added';

/** One test file the change check ran after a worker's edit. */
export interface ChangeRan {
	file: string;
	group: ChangeGroup;
	result: 'pass' | 'fail';
}

/**
 * Why the change check failed an edit: a user of a shared unit broke (compat), an existing test
 * file was altered (frozen), the unit's own existing or new tests failed, or the tester's rows.
 */
export type ChangeCause = 'compat' | 'frozen' | 'existing' | 'added' | 'rows';

/** The change check's report on one edited part, left outside the task folder. */
export interface ChangeVerdict {
	cause?: ChangeCause;
	detail: string;
	ran: ChangeRan[];
}

/** The test files an edit is checked with, and what the last check found. */
export interface PartTests {
	/** Read-only: the unit's own tests and those of the kept parts it composes. */
	existing: string[];
	/** Read-only: the tests of every user of an adapted shared unit. */
	users: string[];
	/** The one new file the worker writes its new assertions in. */
	added: string[];
	results?: ChangeRan[];
}

/** What a change build records on a part beyond a build from scratch. */
export interface PartChange {
	action?: PartAction;
	/** Blob of the target before the build, for a kept or edited unit. */
	base?: string;
	unit?: string;
	tests?: PartTests;
	previousImage?: string | null;
	compatible?: string;
	reason?: string;
	/** The shared unit a new variant leaves alone and stands beside. */
	variantOf?: string;
	/** Why the build will not queue this part: its plan row cannot be built safely. */
	refusal?: string;
}

/** Lookups a change build needs from the tree it started on. */
export interface ChangeLookup {
	exists: (path: string) => boolean;
	blob?: (path: string) => string | undefined;
	testsOf?: (source: string) => string[];
}

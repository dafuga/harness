// @harness-uid u_kw7hf3onif
/**
 * What a planned part is: a shared layout part (sidebar, top bar, page header, dialog frame,
 * tab bar), built first and used by every page; a shared component; a section of the page; or
 * the page.
 */
export type BuildPartKind = 'layout' | 'component' | 'section' | 'page';

/**
 * Why a failed row failed: the worker's code (retry it), the contract or test, the budget, a
 * lost child command, a broken user of a shared unit, auth, infra, or an existing component
 * that differs from the design, which no worker of the build may change.
 */
export type BuildCause =
	| 'code'
	| 'contract'
	| 'budget'
	| 'spawn'
	| 'compat'
	| 'auth'
	| 'infra'
	| 'differs';

/** Deterministic shared-check failures that retrying in the same execution context cannot fix. */
export type CheckExecutionContextKind =
	| 'readonly-queue'
	| 'host-routing'
	| 'stale-candidate'
	| 'lease-rejected'
	| 'process-owner'
	| 'sandbox-submission';

export interface CheckExecutionContext {
	kind: CheckExecutionContextKind;
	routeHost: string;
	route: string;
}

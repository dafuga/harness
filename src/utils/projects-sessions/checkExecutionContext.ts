// @harness-uid u_r8k2m5x9qa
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

export const checkExecutionRouteHost = 'harbor-mbp-2';

const contexts: (CheckExecutionContext & { pattern: RegExp })[] = [
	{
		kind: 'readonly-queue',
		routeHost: checkExecutionRouteHost,
		route: 'submit the exact candidate from a non-sandboxed session on harbor-mbp-2',
		pattern: /readonly database/i
	},
	{
		kind: 'stale-candidate',
		routeHost: checkExecutionRouteHost,
		route: 'rebase the exact candidate onto its base, then submit it on harbor-mbp-2',
		pattern: /behind the default branch/i
	},
	{
		kind: 'lease-rejected',
		routeHost: checkExecutionRouteHost,
		route: 'submit the exact candidate on harbor-mbp-2 under a fresh lease',
		pattern:
			/did not accept the check lease|check lease (?:is invalid|could not be renewed)|no longer owns the shared check lease/i
	},
	{
		kind: 'process-owner',
		routeHost: checkExecutionRouteHost,
		route: 'submit the exact candidate from a non-sandboxed session on harbor-mbp-2',
		pattern: /cannot establish resource request owner|resource request owner/i
	},
	{
		kind: 'host-routing',
		routeHost: checkExecutionRouteHost,
		route: 'submit the exact candidate on harbor-mbp-2',
		pattern: /needs automated E2E or a full check|submit the exact candidates on harbor-mbp-2/i
	},
	{
		kind: 'sandbox-submission',
		routeHost: checkExecutionRouteHost,
		route: 'submit the exact candidate from a non-sandboxed session on harbor-mbp-2',
		pattern:
			/non-sandboxed shared-check submission|waiting on chief of staff.*(?:non-sandboxed|shared-check submission)/i
	}
];

const byKind = new Map(contexts.map((context) => [context.kind, context]));
const tagged = /execution context:\s*([a-z][a-z-]*)/i;

export function checkExecutionRoute(kind: CheckExecutionContextKind): string {
	return byKind.get(kind)?.route ?? contexts[4].route;
}

export function classifyCheckExecutionContext(
	text: string | null | undefined
): CheckExecutionContext | undefined {
	if (!text) return undefined;
	const kind = tagged.exec(text)?.[1].toLowerCase() as CheckExecutionContextKind | undefined;
	const taggedContext = kind ? byKind.get(kind) : undefined;
	if (taggedContext) return publicContext(taggedContext);
	const matched = contexts.find(({ pattern }) => pattern.test(text));
	return matched ? publicContext(matched) : undefined;
}

function publicContext({ kind, routeHost, route }: CheckExecutionContext): CheckExecutionContext {
	return { kind, routeHost, route };
}

import type { HubPageId, HubPagesProps } from '../HubPages.types';
import type {
	HubAdapter,
	HubAssemblyDeps,
	HubAssemblyFailure,
	HubAssemblyInput,
	HubAssemblyManifest,
	HubAssemblyPlan,
	HubStepExecute,
	HubStepRegistry
} from './hubAssemblyRuntime.types';

export type {
	HubAdapter,
	HubAssemblyDeps,
	HubAssemblyFailure,
	HubAssemblyInput,
	HubAssemblyManifest,
	HubAssemblyPlan,
	HubPageId,
	HubPagesProps,
	HubStepExecute,
	HubStepRegistry
};

export type HubAssemblyStrictProblemCode =
	| 'UNMAPPED_ROUTE'
	| 'MALFORMED_MANIFEST'
	| 'UNKNOWN_TARGET'
	| 'UNKNOWN_KIND'
	| 'DUPLICATE_PROP'
	| 'MISSING_BAG'
	| 'MISSING_PROP'
	| 'NULL_PROP'
	| 'UNSUPPORTED_PROP_TYPE'
	| 'UNEXPECTED_PROP'
	| 'UNEXPECTED_VIEW';

/**
 * One completeness defect found by the strict resolver. `scope` is 'shell',
 * the selected page id, 'route' (unmapped path), or 'views' (a view the
 * strict resolver never returns). Messages name props and expected kinds
 * only, never response data.
 */
export interface HubAssemblyStrictProblem {
	scope: string;
	prop: string;
	code: HubAssemblyStrictProblemCode;
	message: string;
}

/** Resolver bound once with the same deps as resolveHubAssembly. */
export interface HubAssemblyStrictRuntime {
	resolve(input: HubAssemblyInput): Promise<HubPagesProps>;
}

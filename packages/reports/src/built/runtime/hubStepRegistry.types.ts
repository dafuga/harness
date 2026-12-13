import type { HubStepRegistry } from './hubAssemblyRuntime.types';

export type {
	HubAssemblyManifest,
	HubStepExecute,
	HubStepRegistry
} from './hubAssemblyRuntime.types';

/** Lazy loader for one discovered step module namespace, as Vite glob returns it. */
export type HubStepModuleLoader = () => Promise<Record<string, unknown>>;

/** Discovered step modules keyed by module path, before allowlist filtering. */
export type HubStepModuleMap = Readonly<Record<string, HubStepModuleLoader>>;

export type HubStepRegistryFailureCode =
	| 'UNKNOWN_KIND'
	| 'MODULE_MISMATCH'
	| 'DUPLICATE_MODULE'
	| 'STEP_MODULE_MISSING'
	| 'STEP_MODULE_LOAD_FAILED'
	| 'STEP_EXPORT_MISSING';

/** One fail-closed registry outcome. Messages carry paths only, never module data. */
export interface HubStepRegistryFailure {
	factory: string;
	step: string;
	module: string;
	code: HubStepRegistryFailureCode;
	message: string;
}

/**
 * Registry load result: every allowlisted manifest step that loaded is
 * present under `${factory}::${step}`; every other allowlisted step is named
 * in `failures` and absent. Nothing is fabricated for a failed step.
 */
export interface HubStepRegistryLoad {
	steps: HubStepRegistry;
	failures: HubStepRegistryFailure[];
}

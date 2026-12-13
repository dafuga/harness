import type { HubPageId, HubPagesProps } from '../HubPages.types';

export type { HubPageId, HubPagesProps };

/**
 * One binding row inside a portable-manifest plan. Rows are copied verbatim
 * from the ui-wiring command plans; extra plan fields (selector, label,
 * component, hashes) are tolerated and ignored. The runtime never loads the
 * `module` path.
 */
export interface HubAssemblyBindingRow {
	kind: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	apiRequest: string;
	module: string;
	route?: string;
}

/** Flat internal row: a manifest row with its plan target attached. */
export interface HubAssemblyBinding extends HubAssemblyBindingRow {
	target: string;
}

/** One command plan inside the portable manifest. */
export interface HubAssemblyPlan {
	plan: string;
	target: string;
	bindings: HubAssemblyBindingRow[];
}

/**
 * The portable bindings manifest exported to
 * packages/reports/specification/hub-pages-command-bindings.json. Bindings the
 * exporter could not tie to a tracked step module are listed in `excluded`
 * and never reach the runtime.
 */
export interface HubAssemblyManifest {
	version: 1;
	bindingCount: number;
	excluded: unknown[];
	plans: HubAssemblyPlan[];
}

/** Signature exported by every generated step module under output/built-factories. */
export type HubStepExecute = (input: Record<string, unknown>) => Promise<Record<string, unknown>>;

/**
 * Real generated step modules keyed `${factory}::${step}` from the binding
 * rows, built by the caller with static imports. The runtime performs no
 * dynamic import and no factory-name remapping.
 */
export type HubStepRegistry = Readonly<Record<string, HubStepExecute>>;

/**
 * Authorized Hub access, injected by the caller. The runtime holds no
 * credentials and imports no server code. `request` returns parsed data;
 * `localInput` supplies the step-input bag for local-only bindings.
 */
export interface HubAdapter {
	request(request: { method: string; path: string; body?: unknown }): Promise<unknown>;
	localInput?(binding: HubAssemblyBinding): Record<string, unknown> | undefined;
	navigate?(route: string): void;
}

export type HubAssemblyFailureCode =
	| 'UNKNOWN_TARGET'
	| 'UNKNOWN_KIND'
	| 'DUPLICATE_PROP'
	| 'MODULE_MISMATCH'
	| 'STEP_MISSING'
	| 'BAD_API_REQUEST'
	| 'LOCAL_INPUT_MISSING'
	| 'ADAPTER_ERROR'
	| 'STEP_ERROR'
	| 'OUTPUT_MISSING'
	| 'OUTPUT_NOT_SCALAR';

/** One fail-closed binding outcome. Messages carry codes/text only, never response data. */
export interface HubAssemblyFailure {
	target: string;
	prop: string;
	factory: string;
	step: string;
	code: HubAssemblyFailureCode;
	message: string;
}

export interface HubAssemblyDeps {
	manifest: HubAssemblyManifest;
	steps: HubStepRegistry;
	adapter: HubAdapter;
}

export interface HubAssemblyResult {
	props: HubPagesProps;
	failures: HubAssemblyFailure[];
}

export interface HubAssemblyInput {
	page?: HubPageId;
	route?: string;
}

export interface HubAssemblyRuntime {
	resolve(input: HubAssemblyInput): Promise<HubAssemblyResult>;
}

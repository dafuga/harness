import type { BrowserApi } from '../../utils/browserApi';
import type {
	HubAdapter,
	HubAssemblyBinding,
	HubAssemblyInput,
	HubAssemblyManifest,
	HubStepRegistry
} from './hubAssemblyRuntime.types';
import type { HubPagesProps } from './hubAssemblyStrict.types';

export type { BrowserApi, HubAssemblyBinding, HubAssemblyManifest, HubStepRegistry };

/**
 * One declared Hub request the live adapter may perform. `body` and `query`
 * exist because the real BrowserApi needs them; the current HubAdapter
 * request shape carries neither, so a bodyless non-GET fails closed in the
 * adapter instead of sending an invented payload (schema gap G1 in
 * output/ember/apilive.progress). When the runtime forwards descriptor
 * bodies, the same adapter sends them unchanged.
 */
export interface HubLiveRequest {
	method: string;
	path: string;
	body?: unknown;
	query?: Readonly<Record<string, string | null | undefined>>;
}

/**
 * Actual signed-in live records, supplied by the host from existing client
 * reads (for example the HubHomeSource home result and snapshot already
 * held by the layout). The adapter never fabricates these: a missing
 * record simply yields no local input and the binding fails closed.
 * `byEndpoint` keys are declared requests such as "GET /api/hub-home";
 * `records` are raw live responses/snapshots to merge; `values` are actual
 * live scalars/records keyed by the host (route params, pathname, scope).
 * Detail entity inputs (task board cards, project summaries and part
 * entity lists placed here by the host from existing client reads) are
 * derived by hubLiveEntityResolver; see liveentities.progress G4/G5.
 */
export interface HubLiveState {
	byEndpoint?: Readonly<Record<string, unknown>>;
	records?: readonly unknown[];
	values?: Readonly<Record<string, unknown>>;
}

export type HubLiveActorId = string | null | undefined | (() => string | null | undefined);

/** Dependencies for the signed-in live adapter; the host owns session and fetches. */
export interface HubLiveAdapterDeps {
	api: BrowserApi;
	manifest: HubAssemblyManifest;
	actorId?: HubLiveActorId;
	liveState?: () => HubLiveState | undefined;
	navigate?: (route: string) => void;
}

/** Adapter plus the declared request allowlist it enforces, for host diagnostics. */
export interface HubLiveAdapter extends HubAdapter {
	declaredRequests: readonly string[];
	request(request: HubLiveRequest): Promise<unknown>;
}

/** Dependencies for the strict live runtime: adapter deps plus real steps. */
export interface HubLiveStrictDeps extends HubLiveAdapterDeps {
	steps: HubStepRegistry;
}

/** Strict-complete resolver bound to the live adapter; rejects instead of partial props. */
export interface HubLiveStrictRuntime {
	adapter: HubLiveAdapter;
	resolve(input: HubAssemblyInput): Promise<HubPagesProps>;
}

export type HubLiveAdapterErrorCode =
	| 'UNDECLARED_REQUEST'
	| 'UNSIGNED'
	| 'UPSTREAM_REFUSED'
	| 'BODY_REQUIRED'
	| 'UNSUPPORTED_METHOD';

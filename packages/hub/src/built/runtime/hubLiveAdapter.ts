import { readHome } from '../../components/projects-sessions/hubHomeClient';
import { flattenHubAssemblyManifest } from './hubAssemblyRuntime';
import { resolveHubAssemblyStrict } from './hubAssemblyStrict';
import type {
	HubLiveAdapter,
	HubLiveAdapterDeps,
	HubLiveAdapterErrorCode,
	HubLiveRequest,
	HubLiveState,
	HubLiveStrictDeps,
	HubLiveStrictRuntime
} from './hubLiveAdapter.types';
import type { HubAssemblyBinding } from './hubAssemblyRuntime.types';

/**
 * Signed-in live adapter for the Hub assembly runtime. Every HTTP call goes
 * through the caller-supplied BrowserApi (the existing same-origin signed-in
 * client) and only for method+path pairs declared in the command-binding
 * manifest. Local-only step inputs come from actual live records the host
 * supplies from existing client reads, merged generically; nothing is
 * defaulted, wrapped under invented keys, or taken from a static fixture.
 * Where the generated step contracts or the HubAdapter request shape cannot
 * carry real data (no request body, no action payload, synthetic step
 * wrappers), the adapter fails closed and the strict resolver rejects, so
 * activation keeps the original route experience until those gaps close.
 * See output/ember/apilive.progress gaps G1-G5.
 */
export class HubLiveAdapterError extends Error {
	readonly code: HubLiveAdapterErrorCode;
	constructor(code: HubLiveAdapterErrorCode, message: string) {
		super(message);
		this.name = 'HubLiveAdapterError';
		this.code = code;
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Declared "METHOD /api/..." requests from the manifest, query-free and sorted. */
export function declaredHubRequests(manifest: HubLiveAdapterDeps['manifest']): readonly string[] {
	const declared = new Set<string>();
	for (const binding of flattenHubAssemblyManifest(manifest)) {
		const match = /^(GET|POST|PUT|PATCH|DELETE) (\/api\/[^\s?#]*)/.exec(binding.apiRequest);
		if (match) declared.add(`${match[1]} ${match[2]}`);
	}
	return [...declared].sort();
}

function splitPath(path: string): { pathname: string; query: Record<string, string> } {
	const [pathname = '', search = ''] = path.split('?', 2);
	const query: Record<string, string> = {};
	for (const [key, value] of new URLSearchParams(search)) query[key] = value;
	return { pathname: pathname.split('#')[0] ?? '', query };
}

function actorOf(deps: HubLiveAdapterDeps): string {
	const value = typeof deps.actorId === 'function' ? deps.actorId() : deps.actorId;
	return typeof value === 'string' ? value : '';
}

/** Merge one actual live record and its envelope child into the bag. */
function mergeRecord(bag: Record<string, unknown>, record: unknown): void {
	if (!isRecord(record)) return;
	for (const [key, value] of Object.entries(record)) bag[key] = value;
	for (const key of ['snapshot', 'data', 'response']) {
		const child = record[key];
		if (isRecord(child)) mergeRecord(bag, child);
	}
}

/** Step-input bag from actual live records only; undefined when no live record exists. */
function liveBag(
	deps: HubLiveAdapterDeps,
	cache: ReadonlyMap<string, unknown>,
	binding?: HubAssemblyBinding
): Record<string, unknown> | undefined {
	const live: HubLiveState | undefined = deps.liveState?.();
	const bag: Record<string, unknown> = { ...(live?.values ?? {}) };
	const records: unknown[] = [...(live?.records ?? []), ...cache.values()];
	for (const value of Object.values(live?.byEndpoint ?? {})) records.push(value);
	for (const record of records) mergeRecord(bag, record);
	if (Object.keys(bag).length === 0) return undefined;
	if (binding) return { ...bag, [binding.port]: { ...bag } };
	return bag;
}

async function performRequest(
	deps: HubLiveAdapterDeps,
	declared: ReadonlySet<string>,
	cache: Map<string, unknown>,
	request: HubLiveRequest
): Promise<unknown> {
	const method = request.method.toUpperCase();
	const { pathname, query } = splitPath(request.path);
	const declaredKey = `${method} ${pathname}`;
	if (!declared.has(declaredKey)) {
		throw new HubLiveAdapterError('UNDECLARED_REQUEST', `undeclared Hub request ${declaredKey}`);
	}
	if (actorOf(deps) === '') {
		throw new HubLiveAdapterError('UNSIGNED', 'signed-in actor is required');
	}
	if (method === 'GET') {
		const live = deps.liveState?.()?.byEndpoint?.[declaredKey];
		if (live !== undefined) return live;
		const mergedQuery = { ...query, ...(request.query ?? {}) };
		// The existing Hub home client owns the GET /api/hub-home semantics:
		// a refused or unverifiable read is granted:false and fails closed here.
		const data =
			pathname === '/api/hub-home'
				? await readHome(deps.api)
				: await deps.api.get(pathname, mergedQuery);
		if (pathname === '/api/hub-home' && (data as { granted?: unknown }).granted !== true) {
			throw new HubLiveAdapterError('UPSTREAM_REFUSED', 'hub-home read was not granted');
		}
		cache.set(declaredKey, data);
		return data;
	}
	if (method !== 'POST' && method !== 'DELETE') {
		throw new HubLiveAdapterError(
			'UNSUPPORTED_METHOD',
			`BrowserApi cannot send ${method} ${pathname}`
		);
	}
	if (request.body === undefined) {
		throw new HubLiveAdapterError(
			'BODY_REQUIRED',
			`${declaredKey} needs a request body the HubAdapter shape does not carry`
		);
	}
	const sent = await deps.api.send(method, pathname, request.body);
	cache.set(declaredKey, sent);
	return sent;
}

/**
 * Create the signed-in live HubAdapter. `api` is the existing BrowserApi
 * from the signed-in browser session; `manifest` is the command-binding
 * manifest whose declared requests form the only allowlist ever called.
 */
export function createHubLiveAdapter(deps: HubLiveAdapterDeps): HubLiveAdapter {
	const declaredRequests = declaredHubRequests(deps.manifest);
	const declared = new Set(declaredRequests);
	const cache = new Map<string, unknown>();
	return {
		declaredRequests,
		request: (request) => performRequest(deps, declared, cache, request),
		localInput: (binding) => liveBag(deps, cache, binding),
		...(deps.navigate ? { navigate: deps.navigate } : {})
	};
}

/**
 * Bind manifest, real steps, and the live adapter once; `resolve` routes
 * through the strict complete resolver, so incomplete bags reject with
 * HubAssemblyStrictError and never surface partial or sample props.
 */
export function createHubLiveStrictRuntime(deps: HubLiveStrictDeps): HubLiveStrictRuntime {
	const adapter = createHubLiveAdapter(deps);
	const { manifest, steps } = deps;
	return {
		adapter,
		resolve: (input) => resolveHubAssemblyStrict({ manifest, steps, adapter }, input)
	};
}

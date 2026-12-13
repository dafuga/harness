import { resolveHubAssembly } from '$reports/built/runtime/hubAssemblyRuntime';
import { loadHubStepRegistry } from '$reports/built/runtime/hubStepRegistry';
import { hubPageRoutes } from '$reports/built/hubPagesRoutes';
import manifestJson from '../../../../reports/specification/hub-pages-command-bindings.json';
import type { HubRequestFn, MacHubAssembly } from './hubAssemblyAdapter.types';
import type {
	HubAssemblyManifest,
	HubPageId,
	HubPagesProps,
	HubStepRegistry
} from '$reports/built/runtime/hubAssemblyRuntime.types';
import type { HubPagesProps as HubViewProps } from '$reports/built/HubPages.types';

const manifest = manifestJson as unknown as HubAssemblyManifest;

/**
 * The authorized adapter for the Mac: every HTTP binding goes through the main-process bridge
 * with the stored Hub credential. No local input is supplied, so local-only bindings fail
 * closed in the runtime instead of inventing values.
 */
export function createMacHubAdapter(hubRequest: HubRequestFn) {
	return { request: (input: { method: string; path: string }) => hubRequest(input) };
}

let stepsPromise: Promise<HubStepRegistry> | undefined;

function loadSteps(): Promise<HubStepRegistry> {
	if (!stepsPromise) {
		stepsPromise = loadHubStepRegistry(manifest).then(({ steps }) => steps);
		stepsPromise.catch(() => {
			stepsPromise = undefined;
		});
	}
	return stepsPromise;
}

/** The concrete pathname whose shell section is active for a page, params filled neutrally. */
export function hubRouteForPage(page: HubPageId): string {
	const route = hubPageRoutes.find((entry) => entry.page === page)?.route ?? '/home';
	return route.replace(/:[^/]+/g, 'detail');
}

/** Whether the resolved props carry any supplied value for the page (the runtime fail-closed gate). */
export function hubViewReady(props: HubPagesProps | undefined, page: HubPageId): boolean {
	const bag = props?.views?.[page];
	return bag !== undefined && Object.keys(bag).length > 0;
}

function wrapActions(bag: Record<string, unknown> | undefined): void {
	if (!bag) return;
	for (const [key, value] of Object.entries(bag)) {
		if (typeof value !== 'function') continue;
		const action = value as () => Promise<unknown>;
		bag[key] = async () => {
			try {
				await action();
			} catch {
				// Fail closed: a rejected action changes no state and surfaces no response data.
			}
		};
	}
}

function wrapProps(props: HubViewProps): HubViewProps {
	wrapActions(props.shell as Record<string, unknown> | undefined);
	for (const bag of Object.values(props.views ?? {}))
		wrapActions(bag as Record<string, unknown> | undefined);
	return props;
}

/** Resolve one page of the shared Hub assembly through the Mac bridge. Throws only on load failure. */
export async function resolveMacHubAssembly(
	hubRequest: HubRequestFn,
	page: HubPageId
): Promise<MacHubAssembly> {
	const steps = await loadSteps();
	const result = await resolveHubAssembly(
		{ manifest, steps, adapter: createMacHubAdapter(hubRequest) },
		{ page }
	);
	return { props: wrapProps(result.props), failures: result.failures };
}

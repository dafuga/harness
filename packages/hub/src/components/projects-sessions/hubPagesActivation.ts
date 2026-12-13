import { hubPageForRoute } from '$reports/built/hubPagesRoutes';
import { resolveHubAssemblyStrict } from '$reports/built/runtime/hubAssemblyStrict';
import type { HubAssemblyDeps } from '$reports/built/runtime/hubAssemblyRuntime.types';
import type { HubPagesProps } from './HubPagesActivation.types';

/**
 * Complete real HubPages props for one signed-in pathname, or null to keep
 * the original route experience. Signed-out, unmapped paths, a missing
 * registry, and every strict-resolver rejection (incomplete bag, missing
 * step, adapter or step failure) return null without partial props, so
 * built-page sample defaults can never surface through this path.
 */
export async function resolveHubPagesActivation(
	deps: HubAssemblyDeps | null,
	actorId: string | null,
	pathname: string
): Promise<HubPagesProps | null> {
	if (actorId === null || actorId === '' || deps === null) return null;
	if (hubPageForRoute(pathname) === null) return null;
	try {
		return await resolveHubAssemblyStrict(deps, { route: pathname });
	} catch {
		return null;
	}
}

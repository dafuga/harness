import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import type { HubApiFactoryEvent } from '../../../lib/factories/hubApiFactoryDispatch.types';
import { PrototypesServerFactory } from '../../../lib/factories/PrototypesServerFactory';
import { hubRuntime } from '../[...path]/hubRuntime';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';

export function servePrototypes({ request, platform, params }: HubApiFactoryEvent) {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	if (params?.plan === 'imports') {
		return PrototypesServerFactory.imports(request, {
			ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
			sessions: overviewSessions(config),
			bucket: config.CACHE,
			now: () => Date.now()
		});
	}
	const runtime = hubRuntime(config);
	return new PrototypesServerFactory(runtime).serve(request, params?.plan);
}

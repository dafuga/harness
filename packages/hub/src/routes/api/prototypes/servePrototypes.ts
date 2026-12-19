import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import type { HubApiFactoryEvent } from '../../../lib/factories/hubApiFactoryDispatch.types';
import { PrototypesServerFactory } from '../../../lib/factories/PrototypesServerFactory';
import { hubRuntime } from '../[...path]/hubRuntime';

export function servePrototypes({ request, platform, params }: HubApiFactoryEvent) {
	const runtime = hubRuntime(hubEnvConfig({ ...env, ...platform?.env }));
	return new PrototypesServerFactory(runtime).serve(request, params?.plan);
}

import type { GrantEnv } from '../../routes/api/cloud-grants/cloudGrant.types';
import { cloudGrant } from '../../routes/api/cloud-grants/cloudGrant';
import { syncProblem } from '../../routes/api/sync/syncHttp';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

function validSeed(value: unknown): boolean {
	return typeof value === 'string' && value.length >= 32;
}

function isGrantEnvReady(env: (App.Platform['env'] & GrantEnv) | undefined): boolean {
	if (!env?.CLOUD_GRANTS || !env.HARNESS_CLOUD_PHONE_KEY || !env.HARNESS_CLOUD_DEVICE_KEY) {
		return false;
	}
	return (
		env.HARNESS_CLOUD_PHONE_KEY !== env.HARNESS_CLOUD_DEVICE_KEY && validSeed(env.CLOUD_GRANT_SEED)
	);
}

/** CloudGrantsFactory handler: validates cloud grant bindings and dispatches grant actions. */
export async function serveCloudGrant({
	request,
	platform,
	params
}: HubApiFactoryEvent): Promise<Response> {
	const env = platform?.env as (App.Platform['env'] & GrantEnv) | undefined;
	if (!isGrantEnvReady(env) || !env?.CLOUD_GRANTS) return syncProblem(503, 'unavailable');
	try {
		const action = params?.action ?? '';
		if (new URL(request.url).pathname !== '/api/cloud-grants/' + action)
			return syncProblem(400, 'invalid-input');
		return await cloudGrant(request, action, env.CLOUD_GRANTS, env);
	} catch {
		return syncProblem(503, 'unavailable');
	}
}

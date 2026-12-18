// @harness-uid u_uhiw73majx
import type { RequestEvent } from '@sveltejs/kit';
import type { GrantEnv } from '../cloudGrant.types';
import { cloudGrant } from '../cloudGrant';
import { syncProblem } from '../../sync/syncHttp';

export async function POST({ request, platform, params }: RequestEvent): Promise<Response> {
	const env = platform?.env as (App.Platform['env'] & GrantEnv) | undefined;
	if (
		!env?.CLOUD_GRANTS ||
		!env.HARNESS_CLOUD_PHONE_KEY ||
		!env.HARNESS_CLOUD_DEVICE_KEY ||
		env.HARNESS_CLOUD_PHONE_KEY === env.HARNESS_CLOUD_DEVICE_KEY ||
		!validSeed(env.CLOUD_GRANT_SEED)
	)
		return syncProblem(503, 'unavailable');
	try {
		return await cloudGrant(request, params.action ?? '', env.CLOUD_GRANTS, env);
	} catch {
		return syncProblem(503, 'unavailable');
	}
}

function validSeed(value: unknown) {
	return typeof value === 'string' && value.length >= 32;
}

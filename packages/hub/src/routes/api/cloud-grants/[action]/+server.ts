// @harness-uid u_uhiw73majx
import type { RequestEvent } from '@sveltejs/kit';
import { cloudGrant } from '../cloudGrant';
import { syncProblem } from '../../sync/syncHttp';

export async function POST({ request, platform, params }: RequestEvent): Promise<Response> {
	const env = platform?.env as
		| (App.Platform['env'] & { HARNESS_CLOUD_PHONE_KEY?: string })
		| undefined;
	if (!env?.DB || !env.HARNESS_CLOUD_PHONE_KEY) return syncProblem(503, 'unavailable');
	try {
		return await cloudGrant(request, params.action ?? '', env.DB, env.HARNESS_CLOUD_PHONE_KEY);
	} catch {
		return syncProblem(503, 'unavailable');
	}
}

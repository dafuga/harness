// @harness-uid u_zsmzh7almv
import { env } from '$env/dynamic/private';
import type { RequestEvent } from '@sveltejs/kit';
import { hubEnvConfig } from '../../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../../../api/tracker-overview/trackerOverviewPolicy';
import { failure, relay } from './relay';

export async function POST({ request, platform }: RequestEvent) {
	try {
		const settings = { ...env, ...platform?.env };
		const sessions = overviewSessions(hubEnvConfig(settings));
		if (!sessions) return failure(503);
		return await relay(request, await sessions.resolve(request), settings, (url, init) =>
			fetch(url, init)
		);
	} catch {
		return failure(503);
	}
}

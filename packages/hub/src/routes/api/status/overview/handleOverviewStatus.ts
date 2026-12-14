import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../../configs/development-tooling/hubEnvConfig';
import {
	OverviewNotSyncedError,
	OverviewReadError,
	readOwnerOverviewStatus
} from '../../../../lib/data/OverviewStatusData';
import { overviewSessions } from '../../tracker-overview/trackerOverviewPolicy';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });

export async function serveReadOverviewStatus(
	request: Request,
	deps: { db: D1Database | null; resolveOwner: (request: Request) => Promise<string | null> }
): Promise<Response> {
	if (request.method !== 'GET') return json({ error: 'method-not-allowed' }, 405);
	const ownerId = await deps.resolveOwner(request);
	if (!ownerId) return json({ error: 'UNAUTHENTICATED' }, 401);
	if (!deps.db) return json({ error: 'unavailable' }, 503);
	try {
		return json(await readOwnerOverviewStatus(deps.db, ownerId), 200);
	} catch (error) {
		if (error instanceof OverviewNotSyncedError) return json({ error: error.code }, 404);
		if (error instanceof OverviewReadError) return json({ error: error.code }, 500);
		return json({ error: 'D1_READ_FAILED' }, 500);
	}
}

export async function handleReadOverviewStatus(
	request: Request,
	platformEnv?: App.Platform['env']
): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platformEnv });
	return serveReadOverviewStatus(request, {
		db: config.DB ?? null,
		resolveOwner: async (req) => (await overviewSessions(config)?.resolve(req))?.actor.id ?? null
	});
}

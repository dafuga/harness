import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../../configs/development-tooling/hubEnvConfig';
import { QuotaReadError, readOwnerQuota } from '../../../../lib/data/QuotaData';
import { overviewSessions } from '../../tracker-overview/trackerOverviewPolicy';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });

export async function serveReadQuota(
	request: Request,
	deps: { db: D1Database | null; resolveOwner: (request: Request) => Promise<string | null> }
): Promise<Response> {
	if (request.method !== 'GET') return json({ error: 'method-not-allowed' }, 405);
	const ownerId = await deps.resolveOwner(request);
	if (!ownerId) return json({ error: 'UNAUTHENTICATED' }, 401);
	if (!deps.db) return json({ error: 'unavailable' }, 503);
	try {
		return json(await readOwnerQuota(deps.db, ownerId), 200);
	} catch (error) {
		if (error instanceof QuotaReadError) return json({ error: error.code }, 500);
		return json({ error: 'D1_READ_FAILED' }, 500);
	}
}

export async function handleReadQuota(
	request: Request,
	platformEnv?: App.Platform['env']
): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platformEnv });
	return serveReadQuota(request, {
		db: config.DB ?? null,
		resolveOwner: async (req) => (await overviewSessions(config)?.resolve(req))?.actor.id ?? null
	});
}

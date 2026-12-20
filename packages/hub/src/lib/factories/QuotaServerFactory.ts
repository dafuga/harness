import { env } from '$env/dynamic/private';
import { quotaSummary } from '$reports/lib/projects-sessions/hub-home/QuotaFactory';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { readPublishedHome } from '../../routes/api/hub-home/homeStore';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import type { OverviewDeps } from '../../routes/api/tracker-overview/trackerOverviewPolicy.types';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const denied = () => Response.json({ error: 'not-found' }, { status: 404, headers });

async function isQuotaOwner(request: Request, deps: OverviewDeps) {
	const session = await deps.sessions?.resolve(request);
	if (!session || session.actor.id !== deps.ownerId) return false;
	return (
		session.kind === 'browser' || (session.kind === 'native' && session.resource === 'projects')
	);
}

function partitionQuota(summary: ReturnType<typeof quotaSummary>) {
	const available = summary.rows.filter((row) => row.status === 'available');
	const stale = summary.rows.filter((row) => row.status === 'stale');
	const notMeasured = [
		...summary.rows.filter((row) => row.status === 'not-measured'),
		...summary.missing.map((provider) => ({
			provider,
			status: 'not-measured' as const,
			stale: false,
			weekly: null,
			session: null,
			weeklyReset: null,
			sessionReset: null
		}))
	];
	return { ...summary, available, stale, notMeasured };
}

export async function serveQuota(request: Request, deps: OverviewDeps) {
	if (request.method !== 'GET' || new URL(request.url).pathname !== '/api/quota' || !deps.ownerId)
		return denied();
	try {
		if (!(await isQuotaOwner(request, deps))) return denied();
		const snapshot = deps.bucket
			? await readPublishedHome(deps.bucket, deps.ownerId, deps.now)
			: null;
		const summary = quotaSummary(snapshot?.providers.quota ?? null, deps.now);
		return Response.json(partitionQuota(summary), { headers });
	} catch {
		return Response.json({ error: 'unavailable' }, { status: 503, headers });
	}
}

export function handleQuota({ request, platform }: HubApiFactoryEvent) {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	return serveQuota(request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		bucket: config.CACHE,
		now: Date.now()
	});
}

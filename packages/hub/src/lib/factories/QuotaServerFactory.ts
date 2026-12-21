import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { readSource } from '@dafuga01/factory-runtime/modules/readSource';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { env } from '$env/dynamic/private';
import { quotaSummary } from '$reports/lib/projects-sessions/hub-home/QuotaFactory';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { readPublishedHome } from '../../routes/api/hub-home/homeStore';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import type { OverviewDeps } from '../../routes/api/tracker-overview/trackerOverviewPolicy.types';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const access = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
});
const replies = respond({
	refusals: { denied: [404, 'not-found'], unavailable: [503, 'unavailable'] }
});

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
	const { ownerId, bucket, now } = deps;
	if (request.method !== 'GET' || new URL(request.url).pathname !== '/api/quota' || !ownerId)
		return replies.refuse('denied');
	try {
		const session = await deps.sessions?.resolve(request);
		if (!access(session, ownerId).allowed) return replies.refuse('denied');
		const published = readSource({
			parse: (home) => {
				const quota = (home as Awaited<ReturnType<typeof readPublishedHome>>)?.providers.quota;
				return quotaSummary(quota ?? null, now);
			}
		});
		const summary = await published(async () =>
			bucket ? readPublishedHome(bucket, ownerId, now) : null
		);
		return replies.json(partitionQuota(summary));
	} catch {
		return replies.refuse('unavailable');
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

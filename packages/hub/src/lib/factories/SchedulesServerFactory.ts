import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { readPublishedHome } from '../../routes/api/hub-home/homeStore';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import type { OverviewDeps } from '../../routes/api/tracker-overview/trackerOverviewPolicy.types';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const denied = () => Response.json({ error: 'not-found' }, { status: 404, headers });
const unavailable = () => Response.json({ error: 'unavailable' }, { status: 503, headers });

function scheduleScope(request: Request) {
	const { pathname, searchParams } = new URL(request.url);
	if (request.method !== 'GET' || pathname !== '/api/schedules') return null;
	const scope = searchParams.get('scope') ?? 'both';
	if (!['work', 'personal', 'both'].includes(scope) || searchParams.getAll('scope').length > 1)
		return null;
	return scope;
}

async function ownerAccess(request: Request, deps: OverviewDeps) {
	const session = await deps.sessions?.resolve(request);
	if (!session || session.actor.id !== deps.ownerId) return false;
	if (session.kind !== 'browser' && !(session.kind === 'native' && session.resource === 'projects'))
		return false;
	return true;
}

/** Only the configured owner can select a view. Timer authority never comes from HTTP. */
export async function serveSchedules(request: Request, deps: OverviewDeps) {
	const scope = scheduleScope(request);
	if (!scope || !deps.ownerId?.trim()) return denied();
	try {
		if (!(await ownerAccess(request, deps))) return denied();
		if (!deps.bucket) return unavailable();
		const home = await readPublishedHome(deps.bucket, deps.ownerId, deps.now);
		if (!home) return unavailable();
		return scheduleResponse(home, scope);
	} catch {
		return unavailable();
	}
}

function scheduleResponse(
	home: NonNullable<Awaited<ReturnType<typeof readPublishedHome>>>,
	scope: string
) {
	const reminders =
		home.reminders?.filter((row) => scope === 'both' || (row.group ?? 'personal') === scope) ??
		null;
	const jobs =
		scope === 'personal'
			? []
			: [...home.scheduled, ...(home.overdue ?? [])].filter((row) => row.recurring);
	return Response.json({ reminders, jobs }, { headers });
}

export function handleSchedules({ request, platform }: HubApiFactoryEvent) {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	return serveSchedules(request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		bucket: config.CACHE,
		now: Date.now()
	});
}

import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { readPublishedHome } from '../../routes/api/hub-home/homeStore';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import type { OverviewDeps } from '../../routes/api/tracker-overview/trackerOverviewPolicy.types';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const access = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
});
const { json, refuse } = respond({
	refusals: { denied: [404, 'not-found'], unavailable: [503, 'unavailable'] }
});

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
	return access(session, deps.ownerId).allowed;
}

/** Only the configured owner can select a view. Timer authority never comes from HTTP. */
export async function serveSchedules(request: Request, deps: OverviewDeps) {
	const scope = scheduleScope(request);
	if (!scope || !deps.ownerId?.trim()) return refuse('denied');
	try {
		if (!(await ownerAccess(request, deps))) return refuse('denied');
		if (!deps.bucket) return refuse('unavailable');
		const home = await readPublishedHome(deps.bucket, deps.ownerId, deps.now);
		if (!home) return refuse('unavailable');
		return scheduleResponse(home, scope);
	} catch {
		return refuse('unavailable');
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
	return json({ reminders, jobs });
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

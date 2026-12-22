import type { Actor } from 'collaboration';
import { listProjects } from '../../../lib/factories/ProjectsServerFactory';
import { readParts } from '../../../lib/factories/PartsServerFactory';
import { hubQuery } from '../[...path]/hub-api-controller/hubHttp';
import { pageAccess, projectFields } from '../../../../../engine/src/pageAccess';
import rules from '../../../../../../designs/page-access.json';
import {
	workspaceReader,
	visiblePlans,
	plansCollection
} from '../../../lib/projects-sessions/hubPlansCollection';
import type { HomeDeps } from './homePolicy.types';
import { readHomeSnapshot } from './homeStore';

const snapshotFields = [
	'overview',
	'incomplete',
	'agents',
	'openAsks',
	'reminders',
	'plans',
	'scheduled',
	'overdue',
	'providers',
	'projectDirectory',
	'providerPreference',
	'quotaUsage',
	'liveOverview'
];
const access = pageAccess(rules, [...snapshotFields, 'projectList', 'projectSnapshot']);

// A person's own collaboration list is independent of the owner-only Home snapshot.
// The project service checks membership again before reading any project content.
export async function readProjects(request: Request, actor: Actor, deps: HomeDeps) {
	const params = new URL(request.url).searchParams;
	const page = params.get('page'),
		resource = params.get('resource');
	const projectId = params.get('projectId');
	if (
		!deps.projects ||
		!page ||
		!resource ||
		params.getAll('page').length !== 1 ||
		params.getAll('resource').length !== 1
	)
		return null;
	if (resource === 'projectList') {
		if (params.size !== 2) return null;
	} else if (
		resource !== 'projectSnapshot' ||
		params.size !== 3 ||
		!projectId ||
		!/^[a-f0-9-]{36}$/.test(projectId)
	)
		return null;
	const allowed = access.authorize({ page }, { actor: actor.id, owner: actor.id });
	if (!allowed?.read.includes(resource)) return null;
	const runtime = deps.projects();
	if (!projectId) return listProjects(runtime, actor);
	return readParts(
		{ ...runtime.connect(), actor, request, projectId, executor: runtime.agent },
		'snapshot',
		hubQuery
	);
}

export async function readPage(page: string, actor: string, deps: HomeDeps) {
	const identity = { actor, owner: deps.ownerId?.trim() ?? '' };
	const reader = workspaceReader(actor, identity.owner);
	const permitted = access.authorize({ page }, identity);
	if (!permitted || (permitted.read.includes('plans') && !plansCollection.permits(reader)))
		return null;
	const result = await access.query({ page }, identity, async (owner) =>
		deps.bucket ? await readHomeSnapshot(deps.bucket, owner, deps.now) : null
	);
	if (result) {
		result.access.read = result.access.read.filter((key) => snapshotFields.includes(key));
		if (result.data) result.data = projectFields(result.data, result.access.read);
	}
	if (result?.data?.plans) result.data.plans = visiblePlans(reader, result.data.plans);
	return result;
}

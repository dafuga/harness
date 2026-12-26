import { views } from '../../../components/projects-sessions/HubRootPage.views';
import type { Actor } from 'collaboration';
import { listProjects } from '../../../lib/factories/ProjectsServerFactory';
import { readParts } from '../../../lib/factories/PartsServerFactory';
import { hubQuery } from '../[...path]/hub-api-controller/hubHttp';
import registry from '../../../../../../designs/page-operations.json';
import {
	pageAccess,
	pageGateway,
	projectFields
} from '../../../../../engine/src/lib/development-tooling/pageAccess';
import rules from '../../../../../../designs/page-access.json';
import {
	workspaceReader,
	visiblePlans,
	plansCollection
} from '../../../components/projects-sessions/HubPlansCollection.model';
import type { HomeDeps } from './homePolicy.types';
import { readHomeSnapshot } from './homeStore';

import { hubRecords } from '../../../lib/projects-sessions/SyncServerFactory.recordDelivery';
import database from '../../../../../../designs/database.json';
import {
	recordEndpoint,
	pageShares,
	d1Driver,
	databasePlan
} from '../../../../../engine/src/lib/development-tooling/recordEvents';
const snapshotFields = registry.sources.filter(
	(key) => key !== 'projectList' && key !== 'projectSnapshot'
);
const model = databasePlan(database);
const access = pageAccess(
	rules,
	registry.sources,
	registry.operations,
	model.fields,
	views.pages,
	model.resources
);
const gateway = pageGateway(registry.execution, registry.operations, access);

// Only the server knows the workspace owner. Project membership is checked by each service.
export function identityFor(actor: string, deps: Pick<HomeDeps, 'ownerId'>) {
	const roles = [actor === deps.ownerId?.trim() ? 'owner' : 'signedIn'];
	return { actor, owner: actor, roles };
}

// Hub serves one workspace per configured owner. Never take a scope or grantor from the URL.
function workspaceShares(deps: Pick<HomeDeps, 'db' | 'ownerId'>) {
	const owner = deps.ownerId?.trim();
	return deps.db && owner ? pageShares(d1Driver(deps.db), 'hub', owner) : undefined;
}
export function hasPageShare(page: string, actor: string, deps: Pick<HomeDeps, 'db' | 'ownerId'>) {
	return access.sharedWith(page, identityFor(actor, deps), workspaceShares(deps));
}

// Only browser sessions use the page endpoint. Native publishing has a separate scope.
// The target factory still enforces membership, CSRF, input validation and replay checks.
export async function pageOperation(request: Request, deps: HomeDeps) {
	if (!deps.localFetch || request.headers.has('authorization')) return null;
	return gateway.handle(
		request,
		async (input) => {
			const session = await deps.sessions?.resolve(input);
			if (session?.kind !== 'browser') return null;
			const actor = session.actor.id;
			return { ...identityFor(actor, deps), platform: 'web' };
		},
		deps.localFetch,
		workspaceShares(deps)
	);
}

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
	const allowed = access.authorize({ page }, identityFor(actor.id, deps));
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
	const identity = { ...identityFor(actor, deps), owner: deps.ownerId?.trim() ?? '' };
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

// The browser never supplies an account, role, callback, or factory name.
export async function recordOperation(request: Request, deps: HomeDeps) {
	if (request.headers.has('authorization')) return null;
	const session = await deps.sessions?.resolve(request);
	if (session?.kind !== 'browser' || !session.actor.id) return null;
	const actor = session.actor.id;
	const endpoint =
		deps.records ??
		(deps.db && database.fields.length
			? recordEndpoint(hubRecords(deps.db, deps.accounts, model), access)
			: null);
	return endpoint ? await endpoint(request, identityFor(actor, deps)) : null;
}

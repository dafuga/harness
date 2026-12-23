import type { Actor } from 'collaboration';
import { listProjects } from '../../../lib/factories/ProjectsServerFactory';
import { readParts } from '../../../lib/factories/PartsServerFactory';
import { hubQuery } from '../[...path]/hub-api-controller/hubHttp';
import registry from '../../../../../../designs/page-operations.json';
import {
	pageAccess,
	pageOperations,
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
	databasePlan
} from '../../../../../engine/src/lib/development-tooling/recordEvents';
const snapshotFields = registry.sources.filter(
	(key) => key !== 'projectList' && key !== 'projectSnapshot'
);
const model = databasePlan(database);
const access = pageAccess(rules, registry.sources, registry.operations, model.fields);
const operations = pageOperations(registry.operations);

// The handler resolves the browser session. Internal requests still run each service's
// own authorization, membership, CSRF, input validation and replay checks.
export async function pageOperation(request: Request, deps: HomeDeps) {
	const url = new URL(request.url);
	const route = operations.decode(url.searchParams, request.method);
	if (!route || !deps.localFetch || request.headers.has('authorization')) return null;
	if (route.operation === 'linked' && route.target !== '/api/remote/hosts?linked=1') return null;
	const guest =
		route.page === 'signin' && route.operation === 'sessionStatus' && request.method === 'GET';
	const session = guest ? null : await deps.sessions?.resolve(request);
	const actor = guest ? 'public' : session?.kind === 'browser' ? session.actor.id : null;
	if (!actor) return null;
	const grants = access.authorize({ page: route.page }, { actor, owner: actor });
	const read = request.method === 'GET';
	if (!grants || !(read ? grants.queries : grants.write).includes(route.operation)) return null;
	if (
		!read &&
		(request.headers.get('origin') !== url.origin ||
			request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
	)
		return null;
	return forwardOperation(request, route.target, deps.localFetch);
}
async function forwardOperation(request: Request, address: string, localFetch: typeof fetch) {
	const url = new URL(request.url);
	const target = new URL(address, url.origin);
	if (target.origin !== url.origin || target.pathname === '/api/hub-home') return null;
	const inner = new Request(target, request);
	const response = await localFetch(inner, { redirect: 'manual' });
	if (response.status >= 300 && response.status < 400) return null;
	const headers = new Headers(response.headers);
	headers.set('Cache-Control', 'private, no-store');
	return new Response(response.body, { status: response.status, headers });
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
	return endpoint
		? await endpoint(request, {
				actor,
				owner: actor,
				roles: Object.hasOwn(model.roles, actor) ? model.roles[actor] : []
			})
		: null;
}

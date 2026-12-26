import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { checkCanOpenProject } from '@dafuga01/factory-runtime/modules/checkCanOpenProject';
import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import { respond } from '@dafuga01/factory-runtime/modules/respond';
import type { Context } from '../../routes/api/[...path]/hub-api-controller/HubApiController.types';
import { hubFail } from '../../utils/development-tooling/hubJson';
import type { hubQuery } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import { hostedCapabilities } from '../../../../desktop/src/utils/hostedCapabilities';
import { pageTimings } from './PartsServerFactory.timings';
import { executable } from './ProjectsServerFactory';

// The front door resolved the session; either kind may act, so the kind is not read here.
const access = checkAccess({ who: 'signed-in', allow: [{ kind: 'browser' }, { kind: 'native' }] });
const receipt = confirmReceipt({ outcomes: ['matched'] });
const { json } = respond({ refusals: {} });
const commitPattern = /^[a-f0-9]{40}$/;
const entityReads = ['entity', 'history', 'source', 'messages', 'threads', 'image'];

function reply(body: unknown, status = 200): Response {
	const response = json(body, status);
	response.headers.set('Referrer-Policy', 'no-referrer');
	return response;
}

/** Answers only with what was asked for; an answer for anything else is not passed on. */
function confirmed<T>(value: T, matches: (value: T) => boolean) {
	return receipt(value, {
		parse: () => value,
		match: () => (matches(value) ? 'matched' : undefined)
	}).confirmed;
}

function asked<T>(value: T, matches: (value: T) => boolean): Response {
	return confirmed(value, matches) ? reply(value) : reply({ error: 'unavailable' }, 503);
}

/** Nothing of a project is read before this person can open it. */
async function mustOpen({ api, actor, projectId }: Context) {
	const canOpen = checkCanOpenProject({
		open: (actorId, project) => api.getProject({ ...actor, id: actorId }, project)
	});
	const access = await canOpen(actor.id, projectId);
	if (!access.allowed || access.project.id !== projectId) return hubFail('forbidden');
}

const singleParams = ['commit', 'branch', 'entityId', 'path', 'version', 'sha256', 'page'];
const repeated = (params: URLSearchParams) =>
	singleParams.some((key) => params.getAll(key).length > 1);

export async function readParts(
	c: Context,
	operation: string,
	parseQuery: typeof hubQuery
): Promise<Response> {
	const { actor, projectId, request } = c;
	if (!access({ actor, kind: 'browser' }).allowed) return reply({ error: 'session-required' }, 401);
	if (request.method !== 'GET') return reply({ error: 'method-denied' }, 405);
	const params = new URL(request.url).searchParams;
	if (repeated(params)) return hubFail('invalid-input');
	const commit = params.get('commit');
	if (operation === 'registry') {
		if (!commit || !commitPattern.test(commit)) return hubFail('invalid-input');
		await mustOpen(c);
		return reply(await c.projection.registry(actor, projectId, commit));
	}
	if (operation === 'snapshot') {
		if (commit !== null && !commitPattern.test(commit)) return hubFail('invalid-input');
		await mustOpen(c);
		return readSnapshot(c, params);
	}
	return readEntity(c, operation, parseQuery);
}
async function readSnapshot(c: Context, params: URLSearchParams) {
	const { actor, api, projection, projectId } = c;
	const commit = params.get('commit');
	const snapshot = await projection.snapshot(actor, projectId, {
		branch: params.get('branch'),
		commit
	});
	if (commit !== null && snapshot.revision.commit !== commit) return hubFail('revision-mismatch');
	if (!confirmed(snapshot, (row) => row.project.id === projectId))
		return reply({ error: 'unavailable' }, 503);
	const timings = await pageTimings(c, snapshot);
	const project = await api.getProject(actor, projectId);
	if (project.id !== projectId) return hubFail('forbidden');
	if (timings && JSON.stringify(project.sourceRepository) !== timings.repository)
		return hubFail('forbidden');
	const agents = await executable(c, project);
	const entities = snapshot.entities.map((row) => {
		if (row.category !== 'pages') return row;
		const web = row.planned ? undefined : timings?.seconds.get(row.id);
		return { ...row, pageSpeed: web === undefined ? null : { loadSeconds: { Web: web } } };
	});
	const shown = {
		...snapshot,
		entities,
		writable: agents && !commit && snapshot.revision.atTip,
		capabilities: hostedCapabilities({ ...project, executionAvailable: agents }, projectId)
	};
	return reply(shown);
}

function parseHistoryPage(raw: string | null): number {
	if (raw === null) return 1;
	if (!/^[1-9]\d*$/.test(raw)) return hubFail('invalid-input');
	const page = Number(raw);
	return Number.isSafeInteger(page) ? page : hubFail('invalid-input');
}

async function readEntity(
	c: Context,
	operation: string,
	parseQuery: typeof hubQuery
): Promise<Response> {
	if (!entityReads.includes(operation)) return reply({ error: 'not-found' }, 404);
	const { actor, api, projection, projectId, request } = c,
		q = parseQuery(request);
	const page =
		operation === 'history' ? parseHistoryPage(new URL(request.url).searchParams.get('page')) : 1;
	await mustOpen(c);
	if (operation === 'image')
		return new Response(new Uint8Array(await projection.image(actor, projectId, q)), {
			headers: {
				'Content-Type': 'image/png',
				'Cache-Control': 'private, no-store',
				'X-Content-Type-Options': 'nosniff'
			}
		});
	if (operation === 'source')
		return asked(await projection.source(actor, projectId, q), (source) => source.path === q.path);
	if (operation === 'history')
		return reply(await projection.history(actor, projectId, { ...q, page }));
	if (operation === 'entity') return reply(await projection.entity(actor, projectId, q));
	if (operation === 'messages') return reply(await projection.messages(actor, projectId, q));
	const { entityId, commit } = q;
	const threads = await api.listThreads(actor, { projectId, entityId, commit });
	return asked(threads, (rows) =>
		rows.every(
			(row) =>
				row.projectId === projectId &&
				row.anchor.entityId === entityId &&
				row.anchor.commit === commit
		)
	);
}

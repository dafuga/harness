import type { Context } from '../../routes/api/[...path]/hub-api-controller/HubApiController.types';
import { hubFail } from '../../utils/development-tooling/hubJson';
import { hubHttp } from '../../utils/networking-security/hub-http/hubHttp';
import type { hubQuery } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import { hostedCapabilities } from '../../../../desktop/src/utils/hostedCapabilities';
import { executable } from './ProjectsServerFactory';

export async function readParts(
	c: Context,
	operation: string,
	parseQuery: typeof hubQuery
): Promise<Response> {
	const { actor, projection, projectId, request } = c;
	if (request.method !== 'GET') return hubHttp({ error: 'method-denied' }, 405);
	const params = new URL(request.url).searchParams;
	for (const key of ['commit', 'branch', 'entityId', 'path', 'version', 'sha256', 'page']) {
		if (params.getAll(key).length > 1) return hubFail('invalid-input');
	}
	if (operation === 'registry') {
		const commit = params.get('commit');
		if (!commit || !/^[a-f0-9]{40}$/.test(commit)) return hubFail('invalid-input');
		return hubHttp(await projection.registry(actor, projectId, commit));
	}
	if (operation === 'snapshot') return readSnapshot(c, params);
	return readEntity(c, operation, parseQuery);
}
async function readSnapshot(c: Context, params: URLSearchParams) {
	const { actor, api, projection, projectId } = c;
	const commit = params.get('commit');
	if (commit !== null && !/^[a-f0-9]{40}$/.test(commit)) return hubFail('invalid-input');
	const snapshot = await projection.snapshot(actor, projectId, {
		branch: params.get('branch'),
		commit
	});
	if (commit !== null && snapshot.revision.commit !== commit) return hubFail('revision-mismatch');
	const project = await api.getProject(actor, projectId),
		agents = await executable(c, project);
	return hubHttp({
		...snapshot,
		writable: agents && !commit && snapshot.revision.atTip,
		capabilities: hostedCapabilities({ ...project, executionAvailable: agents }, projectId)
	});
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
	if (!['entity', 'history', 'source', 'messages', 'threads', 'image'].includes(operation))
		return hubHttp({ error: 'not-found' }, 404);
	const { actor, api, projection, projectId, request } = c,
		q = parseQuery(request);
	const reads = {
		history: () =>
			projection.history(actor, projectId, {
				...q,
				page: parseHistoryPage(new URL(request.url).searchParams.get('page'))
			}),
		entity: () => projection.entity(actor, projectId, q),
		source: () => projection.source(actor, projectId, q),
		messages: () => projection.messages(actor, projectId, q),
		threads: () => api.listThreads(actor, { projectId, entityId: q.entityId, commit: q.commit })
	};
	if (operation === 'image')
		return new Response(new Uint8Array(await projection.image(actor, projectId, q)), {
			headers: {
				'Content-Type': 'image/png',
				'Cache-Control': 'no-store',
				'X-Content-Type-Options': 'nosniff'
			}
		});
	const read = Object.hasOwn(reads, operation) ? reads[operation as keyof typeof reads] : null;
	return read ? hubHttp(await read()) : hubHttp({ error: 'not-found' }, 404);
}

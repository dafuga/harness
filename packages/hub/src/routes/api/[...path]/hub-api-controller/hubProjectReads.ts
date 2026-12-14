import type { Context } from './HubApiController.types';
import { hubFail } from '../../../../utils/development-tooling/hubJson';
import { hubHttp } from '../../../../utils/networking-security/hub-http/hubHttp';
import { hubQuery } from './hubHttp';

/**
 * Project parts reads at one pinned commit: overview, one section list, or one
 * part detail. Membership is enforced by the projection load; the section is
 * allowlisted and the part id is matched against the derived index only.
 */
export async function readParts(c: Context, parts: string[]): Promise<Response> {
	const { actor, projection, projectId, request } = c;
	const commit = new URL(request.url).searchParams.get('commit');
	if (!commit || !/^[a-f0-9]{40}$/.test(commit)) return hubFail('invalid-input');
	const section = parts[4] ?? '';
	if (section === 'overview' && parts.length === 5)
		return hubHttp((await projection.explorerParts(actor, projectId, commit)).overview);
	if (!['pages', 'components', 'factories'].includes(section) || parts.length > 6)
		return hubHttp({ error: 'not-found' }, 404);
	const partId = parts[5];
	if (section === 'pages')
		return hubHttp(
			partId
				? await projection.explorerPart(actor, projectId, commit, 'pages', partId)
				: (await projection.explorerParts(actor, projectId, commit)).pages
		);
	if (section === 'components')
		return hubHttp(
			partId
				? await projection.explorerPart(actor, projectId, commit, 'components', partId)
				: (await projection.explorerParts(actor, projectId, commit)).components
		);
	return hubHttp(
		partId
			? await projection.explorerPart(actor, projectId, commit, 'factories', partId)
			: (await projection.explorerParts(actor, projectId, commit)).factories
	);
}

export async function readEntity(c: Context, operation: string): Promise<Response> {
	if (!['entity', 'history', 'source', 'messages', 'threads', 'image'].includes(operation))
		return hubHttp({ error: 'not-found' }, 404);
	const { actor, api, projection, projectId, request } = c,
		q = hubQuery(request);
	const reads = {
		history: () =>
			projection.history(actor, projectId, {
				...q,
				page: Number(new URL(request.url).searchParams.get('page') ?? '1')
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

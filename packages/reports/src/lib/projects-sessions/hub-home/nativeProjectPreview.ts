import { getContext, setContext } from 'svelte';
import type { PrototypeRevisionRequest } from './prototypeReview.types';
import type { AppViewerFetcher } from './appViewerAdapter.types';

export type ProjectPreviewRequest = (input: {
	method: 'GET' | 'POST';
	path: string;
	body?: string;
}) => Promise<{ status: number; data: unknown }>;

interface Bridges {
	prototypeRequest?: PrototypeRevisionRequest;
	projectPreviewRequest?: ProjectPreviewRequest;
}

const key = Symbol('projectPreview');
export function providePreview(read: () => Bridges | undefined) {
	setContext(key, read);
}

export function usePreview() {
	return getContext<(() => Bridges | undefined) | undefined>(key) ?? (() => undefined);
}

function allowedRead(route: string) {
	if (['platforms', 'apps', 'apps/builds', 'comments', 'comments?refresh=1'].includes(route))
		return true;
	if (!route.startsWith('comments?') || route.includes('#')) return false;
	const params = new URLSearchParams(route.slice(9));
	return (
		!!params.get('version') &&
		[...params.keys()].every(
			(k) => ['version', 'host', 'part', 'page'].includes(k) && params.getAll(k).length === 1
		)
	);
}

function allowedWrite(route: string) {
	return (
		route === 'comments' ||
		/^(?:comments\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/reply|apps\/builds\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/open)$/.test(
			route
		)
	);
}

function catalogRoute(base: string, route: string) {
	return (
		base === '/api/projects/harness/' &&
		/^catalog(?:\/[a-z0-9-]{1,100}\.png)?$/.test(route) &&
		!/[\r\n]/.test(route)
	);
}
function requestFor(
	base: string,
	path: string,
	method: string,
	body?: BodyInit | null
): Parameters<ProjectPreviewRequest>[0] {
	if (!path.startsWith(base)) throw Error('Project mismatch');
	const route = path.slice(base.length);
	if (method === 'GET' && body == null && (catalogRoute(base, route) || allowedRead(route)))
		return { method, path };
	if (method === 'POST' && typeof body === 'string' && allowedWrite(route))
		return { method, path, body };
	throw Error('Invalid preview request');
}

export function previewFetcher(
	native: Bridges | undefined,
	project: string,
	slug = project
): AppViewerFetcher | undefined {
	if (!native) return undefined;
	const validProject = /^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(project);
	const base = '/api/projects/' + encodeURIComponent(project) + '/';
	const history = '/api/prototypes/imports?project=' + encodeURIComponent(slug) + '&history=1';
	const send = validProject ? native.projectPreviewRequest : undefined;
	return async (path, { signal, method = 'GET', body } = {}) => {
		signal?.throwIfAborted();
		if (method === 'GET' && path === history && native.prototypeRequest) {
			const result = await native.prototypeRequest({ method, project: slug, history: true });
			signal?.throwIfAborted();
			return Response.json(result);
		}
		if (!send) throw Error('Project preview unavailable');
		const { status, data } = await send(requestFor(base, path, method, body));
		signal?.throwIfAborted();
		return Response.json(data, { status });
	};
}

/** App previews inherit both grants. An imported prototype may also provide its own reader. */
export function comparisonAccess(
	native: Bridges | undefined,
	project: string,
	slug = project,
	reader?: PrototypeRevisionRequest
) {
	const nativeRequest = reader ?? native?.prototypeRequest;
	if (nativeRequest && !native?.projectPreviewRequest) return { nativeRequest, fetcher: undefined };
	const grants = nativeRequest ? { ...native, prototypeRequest: nativeRequest } : native;
	return { nativeRequest, fetcher: previewFetcher(grants, project, slug) };
}

/** The browser host supplies its page transport. Other hosts keep their own bridges. */
export function pageFetch(page: string) {
	return getContext<((name: string) => typeof fetch) | undefined>('harness:page-fetch')?.(page);
}

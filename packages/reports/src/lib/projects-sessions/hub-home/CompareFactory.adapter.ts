import {
	APPS_BUILDS_SCHEMA,
	APPS_LIST_SCHEMA,
	compareHttpFailure,
	extractCompareComments,
	mapPrototypeHistory
} from './CompareFactory.adapter.schemas';
import type {
	CompareJsonFetchResult,
	CompareSourcesLoadOptions,
	CompareSourcesLoadResult
} from './CompareFactory.adapter.types';

export { openCompareBuild } from './CompareFactory.adapter.open';
export {
	APPS_BUILDS_SCHEMA,
	APPS_LIST_SCHEMA,
	BUILD_OPEN_INTENT_SCHEMA,
	COMMENTS_LIST_SCHEMA,
	PROTOTYPE_HISTORY_SCHEMA
} from './CompareFactory.adapter.schemas';

const isAbortError = (err: unknown): boolean => err instanceof Error && err.name === 'AbortError';
const cancelledResult = (): CompareSourcesLoadResult => ({
	ok: false,
	reason: 'UNAVAILABLE',
	aborted: true,
	message: 'Compare refresh cancelled.'
});
const failHttp = (status: number, message: string): CompareSourcesLoadResult => ({
	ok: false,
	status,
	...compareHttpFailure(status, message)
});

async function fetchJson(
	url: string,
	fetcher: NonNullable<CompareSourcesLoadOptions['fetcher']>,
	signal?: AbortSignal
): Promise<CompareJsonFetchResult> {
	const init: RequestInit = { cache: 'no-store', credentials: 'same-origin', redirect: 'error' };
	const res = await fetcher(url, signal ? { ...init, signal } : init);
	return res.ok ? { ok: true, data: await res.json() } : { ok: false, status: res.status };
}

function extractBuilds(projectId: string, res: CompareJsonFetchResult) {
	if (!res.ok) return { revision: null, builds: [] };
	const parsed = APPS_BUILDS_SCHEMA.safeParse(res.data);
	if (!parsed.success || parsed.data.projectId !== projectId) return { revision: null, builds: [] };
	return {
		revision: parsed.data.revision,
		builds: parsed.data.builds.map((b) => ({
			...b,
			unavailableReason: b.unavailableReason ?? undefined,
			nearestOpenableVersion: b.nearestOpenableVersion ?? undefined
		}))
	};
}

function extractCommentsPayload(projectId: string, res: CompareJsonFetchResult) {
	if (!res.ok) return { comments: [] };
	const { comments, commentReceipts } = extractCompareComments(res.data, projectId);
	return Object.keys(commentReceipts).length ? { comments, commentReceipts } : { comments };
}

function protoOnlyPayload(
	projectId: string,
	appsRes: CompareJsonFetchResult,
	proto: ReturnType<typeof mapPrototypeHistory>,
	commentsRes: CompareJsonFetchResult
): CompareSourcesLoadResult {
	if (!appsRes.ok && appsRes.status !== 404) return failHttp(appsRes.status, 'Apps unavailable.');
	if (!proto) {
		return appsRes.ok
			? { ok: false, reason: 'INVALID_RESPONSE', message: 'Apps response was invalid.' }
			: failHttp(appsRes.status, 'Apps unavailable.');
	}
	return {
		ok: true,
		projectId,
		revision: proto.latestRevision,
		buildsRevision: null,
		environments: [],
		builds: [],
		prototypeVersions: proto.versions,
		...extractCommentsPayload(projectId, commentsRes)
	};
}

function buildSourcesPayload(
	projectId: string,
	appsRes: CompareJsonFetchResult,
	extras: readonly [CompareJsonFetchResult, CompareJsonFetchResult, CompareJsonFetchResult | null],
	refresh: boolean
): CompareSourcesLoadResult {
	const [buildsRes, commentsRes, protoRes] = extras;
	if (refresh && !commentsRes.ok) return failHttp(commentsRes.status, 'Comment refresh failed.');
	const proto = protoRes?.ok ? mapPrototypeHistory(protoRes.data) : null;
	if (!appsRes.ok) return protoOnlyPayload(projectId, appsRes, proto, commentsRes);
	const apps = APPS_LIST_SCHEMA.safeParse(appsRes.data);
	if (!apps.success || apps.data.projectId !== projectId) {
		return { ok: false, reason: 'INVALID_RESPONSE', message: 'Apps response was invalid.' };
	}
	const { revision: buildsRevision, builds } = extractBuilds(projectId, buildsRes);
	return {
		ok: true,
		projectId,
		revision: apps.data.revision,
		buildsRevision,
		environments: apps.data.environmentsInOrder.map((e) => ({
			id: e.environment,
			version: e.version,
			health: e.health,
			live: e.live,
			asleep: e.asleep
		})),
		builds,
		prototypeVersions: proto?.versions ?? [],
		...extractCommentsPayload(projectId, commentsRes)
	};
}

async function fetchSources(
	pid: string,
	opts: CompareSourcesLoadOptions
): Promise<CompareSourcesLoadResult> {
	const fetcher = opts.fetcher ?? fetch;
	const base = `/api/projects/${encodeURIComponent(pid)}`;
	const commentsUrl = opts.refresh ? `${base}/comments?refresh=1` : `${base}/comments`;
	const slug = opts.prototypeProjectSlug;
	const protoUrl = slug
		? `/api/prototypes/imports?project=${encodeURIComponent(slug)}&history=1`
		: null;
	const [appsRes, buildsRes, commentsRes, protoRes] = await Promise.all([
		fetchJson(`${base}/apps`, fetcher, opts.signal),
		fetchJson(`${base}/apps/builds`, fetcher, opts.signal),
		fetchJson(commentsUrl, fetcher, opts.signal),
		protoUrl ? fetchJson(protoUrl, fetcher, opts.signal) : Promise.resolve(null)
	]);
	if (opts.signal?.aborted) return cancelledResult();
	return buildSourcesPayload(
		pid,
		appsRes,
		[buildsRes, commentsRes, protoRes],
		Boolean(opts.refresh)
	);
}

/** Read and validate Hub Apps, Builds, Comments (optionally refresh=1) and Prototype history. */
export async function readCompareSources(
	options: CompareSourcesLoadOptions
): Promise<CompareSourcesLoadResult> {
	const projectId = options.projectId.trim();
	if (!projectId) {
		return { ok: false, reason: 'UNAUTHORIZED_ACCESS', message: 'No project selected.' };
	}
	if (options.signal?.aborted) return cancelledResult();
	try {
		return await fetchSources(projectId, options);
	} catch (error) {
		return options.signal?.aborted || isAbortError(error)
			? cancelledResult()
			: { ok: false, reason: 'UNAVAILABLE', message: 'Compare sources are currently unavailable.' };
	}
}

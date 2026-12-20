import {
	APPS_BUILDS_SCHEMA,
	APPS_LIST_SCHEMA,
	BUILD_OPEN_INTENT_SCHEMA,
	compareHttpFailure,
	mapCompareComments,
	mapPrototypeHistory
} from './CompareFactory.adapter.schemas';
import type {
	CompareBuildOpenOptions,
	CompareBuildOpenResult,
	CompareSourcesLoadOptions,
	CompareSourcesLoadResult
} from './CompareFactory.adapter.types';
import type { CompareFactoryErrorCode } from './CompareFactory.types';

export {
	APPS_BUILDS_SCHEMA,
	APPS_LIST_SCHEMA,
	BUILD_OPEN_INTENT_SCHEMA,
	COMMENTS_LIST_SCHEMA,
	PROTOTYPE_HISTORY_SCHEMA
} from './CompareFactory.adapter.schemas';

type JsonFetchResult = { ok: true; data: unknown } | { ok: false; status: number };

async function fetchJson(
	url: string,
	fetcher: NonNullable<CompareSourcesLoadOptions['fetcher']>,
	init?: RequestInit
): Promise<JsonFetchResult> {
	const response = await fetcher(url, {
		cache: 'no-store',
		credentials: 'same-origin',
		redirect: 'error',
		...init
	});
	if (!response.ok) return { ok: false, status: response.status };
	return { ok: true, data: await response.json() };
}

function extractBuilds(projectId: string, res: JsonFetchResult) {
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

function protoOnlyPayload(
	projectId: string,
	appsRes: JsonFetchResult,
	proto: ReturnType<typeof mapPrototypeHistory>,
	commentsRes: JsonFetchResult
): CompareSourcesLoadResult {
	if (!appsRes.ok && appsRes.status !== 404) {
		return {
			ok: false,
			status: appsRes.status,
			...compareHttpFailure(appsRes.status, 'Apps unavailable.')
		};
	}
	if (!proto) {
		if (!appsRes.ok) {
			return {
				ok: false,
				status: appsRes.status,
				...compareHttpFailure(appsRes.status, 'Apps unavailable.')
			};
		}
		return { ok: false, reason: 'INVALID_RESPONSE', message: 'Apps response was invalid.' };
	}
	return {
		ok: true,
		projectId,
		revision: proto.latestRevision,
		buildsRevision: null,
		environments: [],
		builds: [],
		prototypeVersions: proto.versions,
		comments: commentsRes.ok ? mapCompareComments(commentsRes.data) : []
	};
}

function buildSourcesPayload(
	projectId: string,
	appsRes: JsonFetchResult,
	extras: readonly [JsonFetchResult, JsonFetchResult, JsonFetchResult | null]
): CompareSourcesLoadResult {
	const [buildsRes, commentsRes, protoRes] = extras;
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
		comments: commentsRes.ok ? mapCompareComments(commentsRes.data) : []
	};
}

/** Read and validate real Hub Apps, Builds, Comments and Prototype revision history endpoints. */
export async function readCompareSources(
	options: CompareSourcesLoadOptions
): Promise<CompareSourcesLoadResult> {
	const projectId = options.projectId.trim();
	if (!projectId) {
		return { ok: false, reason: 'UNAUTHORIZED_ACCESS', message: 'No project selected.' };
	}
	const fetcher = options.fetcher ?? fetch;
	const base = `/api/projects/${encodeURIComponent(projectId)}`;
	const protoUrl = options.prototypeProjectSlug
		? `/api/prototypes/imports?project=${encodeURIComponent(options.prototypeProjectSlug)}&history=1`
		: null;
	try {
		const [appsRes, buildsRes, commentsRes, protoRes] = await Promise.all([
			fetchJson(`${base}/apps`, fetcher),
			fetchJson(`${base}/apps/builds`, fetcher),
			fetchJson(`${base}/comments`, fetcher),
			protoUrl ? fetchJson(protoUrl, fetcher) : Promise.resolve(null)
		]);
		return buildSourcesPayload(projectId, appsRes, [buildsRes, commentsRes, protoRes]);
	} catch {
		return {
			ok: false,
			reason: 'UNAVAILABLE',
			message: 'Compare sources are currently unavailable.'
		};
	}
}

async function parseOpenError(response: Response): Promise<CompareBuildOpenResult> {
	const payload = (await response.json().catch(() => null)) as {
		nearestOpenableVersion?: string;
		message?: string;
	} | null;
	const base = compareHttpFailure(
		response.status,
		payload?.message ?? 'Build could not be opened.'
	);
	const nearest = payload?.nearestOpenableVersion;
	const reason: CompareFactoryErrorCode = nearest ? 'OLD_BUILD_UNAVAILABLE' : base.reason;
	return {
		ok: false,
		reason,
		status: response.status,
		message: base.message,
		...(nearest ? { nearestOpenableVersion: nearest } : {})
	};
}

/** POST /api/projects/[project]/apps/builds/[version]/open and validate the returned typed intent. */
export async function openCompareBuild(
	options: CompareBuildOpenOptions
): Promise<CompareBuildOpenResult> {
	const projectId = options.projectId.trim();
	const version = options.version.trim();
	if (!projectId || !version) {
		return {
			ok: false,
			reason: 'INVALID_RESPONSE',
			message: 'Project and build version are required.'
		};
	}
	const fetcher = options.fetcher ?? fetch;
	const url = `/api/projects/${encodeURIComponent(projectId)}/apps/builds/${encodeURIComponent(version)}/open`;
	try {
		const response = await fetcher(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			credentials: 'same-origin',
			redirect: 'error',
			body: JSON.stringify({
				expectedRevision: options.expectedRevision,
				...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {})
			})
		});
		if (!response.ok) return await parseOpenError(response);
		const parsed = BUILD_OPEN_INTENT_SCHEMA.safeParse(await response.json());
		if (!parsed.success || parsed.data.intent.projectId !== projectId) {
			return { ok: false, reason: 'INVALID_RESPONSE', message: 'Build open response was invalid.' };
		}
		return { ok: true, intent: parsed.data.intent };
	} catch {
		return { ok: false, reason: 'UNAVAILABLE', message: 'Build open request failed.' };
	}
}

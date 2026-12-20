import { BUILD_OPEN_INTENT_SCHEMA, compareHttpFailure } from './CompareFactory.adapter.schemas';
import type {
	CompareBuildOpenOptions,
	CompareBuildOpenResult
} from './CompareFactory.adapter.types';
import type { CompareFactoryErrorCode } from './CompareFactory.types';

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
	const url = `/api/projects/${encodeURIComponent(projectId)}/apps/builds/${encodeURIComponent(version)}/open`;
	try {
		const body = JSON.stringify({
			expectedRevision: options.expectedRevision,
			...(options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {})
		});
		const res = await (options.fetcher ?? fetch)(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			credentials: 'same-origin',
			redirect: 'error',
			body
		});
		if (!res.ok) return await parseOpenError(res);
		const parsed = BUILD_OPEN_INTENT_SCHEMA.safeParse(await res.json());
		if (!parsed.success || parsed.data.intent.projectId !== projectId) {
			return { ok: false, reason: 'INVALID_RESPONSE', message: 'Build open response was invalid.' };
		}
		return { ok: true, intent: parsed.data.intent };
	} catch {
		return { ok: false, reason: 'UNAVAILABLE', message: 'Build open request failed.' };
	}
}

import { json } from '@sveltejs/kit';
import { readBuiltStatus } from '../explorer/readPartBuilt';
import { readCommitDetail } from '../explorer/readPartCommit';
import { readPartHistory } from '../explorer/readPartHistory';
import type { ExplorerReadResult } from '../explorer/readPartHistory.types';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';
import { explorerAllowed, projectCatalog, projectGitSnapshot } from './PartsServerFactory.explore';

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

const STATUS_BY_CODE: Record<string, number> = {
	INVALID_PART: 400,
	INVALID_COMMIT: 400,
	INVALID_PROJECT: 400,
	PART_NOT_FOUND: 404,
	COMMIT_NOT_FOUND: 404,
	PROJECT_NOT_FOUND: 404,
	GIT_UNAVAILABLE: 503
};

function respond<T>(result: ExplorerReadResult<T>): Response {
	if (result.ok) return json(result.data, { headers });
	const status = STATUS_BY_CODE[result.code] ?? 500;
	return json(
		{
			error: result.code,
			message: result.message,
			...(result.nearestOnMain !== undefined ? { nearestOnMain: result.nearestOnMain } : {})
		},
		{ status, headers }
	);
}

function singleParam(params: URLSearchParams, key: string): string | null | undefined {
	const values = params.getAll(key);
	if (values.length === 0) return null;
	if (values.length > 1) return undefined;
	return values[0].trim() || null;
}

function parseLimit(raw: string | null): number | undefined {
	if (raw === null) return undefined;
	if (!/^[1-9]\d*$/.test(raw)) return undefined;
	const n = Number(raw);
	return Number.isSafeInteger(n) ? Math.min(n, 100) : undefined;
}

/** ExplorerFactory handler: serves real git commit history for a catalog part. */
export async function serveExplorePartsHistory(event: HubApiFactoryEvent): Promise<Response> {
	if (!(await explorerAllowed(event))) return new Response(null, { status: 404, headers });
	const part = event.params?.part ?? '';
	const params = new URL(event.request.url).searchParams;
	const commit = singleParam(params, 'commit');
	const limitRaw = singleParam(params, 'limit');
	if (commit === undefined || limitRaw === undefined) {
		return json(
			{ error: 'INVALID_INPUT', message: 'Duplicate query parameter.' },
			{ status: 400, headers }
		);
	}
	return respond(
		readPartHistory({
			root: process.cwd(),
			snapshot: projectCatalog(),
			part,
			commit,
			limit: parseLimit(limitRaw),
			gitSnapshot: projectGitSnapshot()
		})
	);
}

/** ExplorerFactory handler: serves diff, screenshot refs and measures for one commit or range. */
export async function serveExplorePartsCommit(event: HubApiFactoryEvent): Promise<Response> {
	if (!(await explorerAllowed(event))) return new Response(null, { status: 404, headers });
	const sha = event.params?.sha ?? '';
	const params = new URL(event.request.url).searchParams;
	const from = singleParam(params, 'from');
	const to = singleParam(params, 'to');
	const part = singleParam(params, 'part');
	if (from === undefined || to === undefined || part === undefined) {
		return json(
			{ error: 'INVALID_INPUT', message: 'Duplicate query parameter.' },
			{ status: 400, headers }
		);
	}
	return respond(
		readCommitDetail({
			root: process.cwd(),
			snapshot: projectCatalog(),
			sha,
			from,
			to,
			part,
			gitSnapshot: projectGitSnapshot()
		})
	);
}

/** ExplorerFactory handler: serves real built-yet status per part, page and project. */
export async function serveExplorePartsBuilt(event: HubApiFactoryEvent): Promise<Response> {
	if (!(await explorerAllowed(event))) return new Response(null, { status: 404, headers });
	const project = event.params?.project ?? '';
	return respond(
		readBuiltStatus({
			project,
			root: process.cwd(),
			snapshot: projectCatalog(),
			gitSnapshot: projectGitSnapshot()
		})
	);
}

// @harness-generated operation-api-v1
import { executeReadOpenAsks } from '../../../../../../output/built-factories/ReadOpenAsks/steps/read-open-asks/read-open-asks';
import * as Data from '../../../lib/data/NeedsYouData';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { hubRateLimit } from '../[...path]/hubRateLimit';

export type ReadOpenAsksPlatformEnv = App.Platform['env'];
const json = (value: unknown, status = 200) =>
	Response.json(value, {
		status,
		headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
	});

function parseQuery(url: URL): { cursor?: string; limit?: number } | null {
	for (const name of url.searchParams.keys()) {
		if (name !== 'cursor' && name !== 'limit') return null;
	}
	const input: { cursor?: string; limit?: number } = {};
	if (url.searchParams.has('cursor')) {
		const cursor = url.searchParams.get('cursor')?.trim() ?? '';
		if (!cursor || cursor.length > 200) return null;
		input.cursor = cursor;
	}
	if (url.searchParams.has('limit')) {
		const limit = Number(url.searchParams.get('limit'));
		if (!Number.isInteger(limit) || limit < 1 || limit > 100) return null;
		input.limit = limit;
	}
	return input;
}

function validateOutput(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	const record = value as Record<string, unknown>;
	const items = record['asks'];
	const next = record.nextCursor ?? null;
	if (!Array.isArray(items) || (next !== null && typeof next !== 'string')) return null;
	return { asks: items, nextCursor: next };
}

function operationFailure(error: unknown): Response {
	const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
	if (
		code === 'INVALID_REQUEST' ||
		code === 'MALFORMED_REQUEST' ||
		code === 'invalid-input' ||
		code === 'invalid-request'
	)
		return json({ error: 'invalid-input' }, 400);
	if (code === 'UNAUTHENTICATED') return json({ error: 'session-required' }, 401);
	if (code === 'UNAUTHORIZED') return json({ error: 'forbidden' }, 403);
	if (code === 'NOT_FOUND') return json({ error: 'not-found' }, 404);
	const response = hubHttpFailure(error);
	response.headers.set('Cache-Control', 'private, no-store');
	return response;
}

export async function handleReadOpenAsks(
	request: Request,
	platformEnv?: ReadOpenAsksPlatformEnv
): Promise<Response> {
	if (request.method !== 'GET') return json({ error: 'method-not-allowed' }, 405);
	const config = hubEnvConfig({ ...env, ...platformEnv });
	try {
		const limited = await hubRateLimit({
			request,
			db: config.DB,
			secret: config.HARNESS_SESSION_SECRET,
			ip: request.headers.get('CF-Connecting-IP') ?? undefined
		});
		if (limited) return limited;
		const session = await overviewSessions(config)?.resolve(request);
		if (!session) return json({ error: 'session-required' }, 401);
		if (
			!config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID ||
			session.actor.id !== config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID
		)
			return json({ error: 'forbidden' }, 403);
		if (!config.DB) return json({ error: 'unavailable' }, 503);
		const query = parseQuery(new URL(request.url));
		if (!query) return json({ error: 'invalid-input' }, 400);
		const db = config.DB;
		const ownerId = session.actor.id;
		let unreadable = 0;
		const d1 = async (
			action: string,
			req: Record<string, unknown>
		): Promise<Record<string, unknown>> => {
			if (action !== 'read' || req.operation !== 'ReadOpenAsks')
				throw Object.assign(new Error('Unsupported operation'), { code: 'invalid-input' });
			const result = await Data.listOpenAsks(db, ownerId, {
				cursor: typeof req.cursor === 'string' ? req.cursor : undefined,
				limit: typeof req.limit === 'number' ? req.limit : undefined
			});
			unreadable = result.unreadable;
			return result as unknown as Record<string, unknown>;
		};
		const output = validateOutput(await executeReadOpenAsks(query, { d1 }));
		if (!output) return json({ error: 'invalid-output' }, 502);
		// The ReadOpenAsks step returns only its named fields, so the count travels beside it.
		return json({ ...output, unreadable });
	} catch (error) {
		return operationFailure(error);
	}
}

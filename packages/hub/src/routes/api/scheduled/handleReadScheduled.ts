// @harness-generated operation-api-v1
import { executeReadScheduled } from '../../../../../../output/built-factories/ReadScheduled/steps/read-scheduled/read-scheduled';
import * as Data from '../../../lib/data/ScheduledData';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { hubRateLimit } from '../[...path]/hubRateLimit';

export type ReadScheduledPlatformEnv = App.Platform['env'];
const json = (value: unknown, status = 200) =>
	Response.json(value, {
		status,
		headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
	});

const queryNames = new Set(['cursor', 'limit', 'source', 'from', 'to']);

/** Adds from and to, or returns false when either is not a whole number or the range is empty. */
function readWindow(url: URL, input: Data.ReadScheduledQuery): boolean {
	for (const name of ['from', 'to'] as const) {
		const raw = url.searchParams.get(name);
		if (raw === null) continue;
		if (!/^\d{1,15}$/.test(raw)) return false;
		input[name] = Number(raw);
	}
	return (input.from ?? 0) < (input.to ?? Number.MAX_SAFE_INTEGER);
}

export function parseQuery(url: URL): Data.ReadScheduledQuery | null {
	for (const name of url.searchParams.keys()) {
		if (!queryNames.has(name)) return null;
	}
	const input: Data.ReadScheduledQuery = {};
	if (!readWindow(url, input)) return null;
	const source = url.searchParams.get('source');
	if (source !== null) {
		if (source !== 'tracker' && source !== 'claude' && source !== 'all') return null;
		input.source = source;
	}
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
	const items = record['runs'];
	const next = record.nextCursor ?? null;
	if (!Array.isArray(items) || (next !== null && typeof next !== 'string')) return null;
	return { runs: items, nextCursor: next };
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

export async function handleReadScheduled(
	request: Request,
	platformEnv?: ReadScheduledPlatformEnv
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
		const d1 = async (
			action: string,
			req: Record<string, unknown>
		): Promise<Record<string, unknown>> => {
			if (action !== 'read' || req.operation !== 'ReadScheduled')
				throw Object.assign(new Error('Unsupported operation'), { code: 'invalid-input' });
			return (await Data.listScheduled(db, ownerId, {
				source: query.source,
				from: query.from,
				to: query.to,
				cursor: typeof req.cursor === 'string' ? req.cursor : undefined,
				limit: typeof req.limit === 'number' ? req.limit : undefined
			})) as unknown as Record<string, unknown>;
		};
		// The ReadScheduled step does not name the date range yet, so it travels beside the step.
		const stepInput = Object.fromEntries(
			Object.entries(query).filter(([name]) => name !== 'from' && name !== 'to')
		);
		const output = validateOutput(await executeReadScheduled(stepInput, { d1 }));
		if (!output) return json({ error: 'invalid-output' }, 502);
		return json(output);
	} catch (error) {
		return operationFailure(error);
	}
}

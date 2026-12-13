// @harness-generated operation-api-v1
import { executeReadReminders } from '../../../../../../output/built-factories/ReadReminders/steps/read-reminders/read-reminders';
import * as Data from '../../../lib/data/RemindersData';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { hubRateLimit } from '../[...path]/hubRateLimit';

export type ReadRemindersPlatformEnv = App.Platform['env'];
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
	const items = record['liveReminders'];
	const next = record.nextCursor ?? null;
	if (!Array.isArray(items) || (next !== null && typeof next !== 'string')) return null;
	return { liveReminders: items, nextCursor: next };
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

export async function handleReadReminders(
	request: Request,
	platformEnv?: ReadRemindersPlatformEnv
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
			if (action !== 'read' || req.operation !== 'ReadReminders')
				throw Object.assign(new Error('Unsupported operation'), { code: 'invalid-input' });
			return (await Data.listReminders(db, ownerId, {
				cursor: typeof req.cursor === 'string' ? req.cursor : undefined,
				limit: typeof req.limit === 'number' ? req.limit : undefined
			})) as unknown as Record<string, unknown>;
		};
		const output = validateOutput(await executeReadReminders(query, { d1 }));
		if (!output) return json({ error: 'invalid-output' }, 502);
		return json(output);
	} catch (error) {
		return operationFailure(error);
	}
}

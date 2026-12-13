// @harness-generated tasks-api-v1
import { env } from '$env/dynamic/private';
import { z } from 'zod';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import * as TasksData from '../../../lib/data/TasksData';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { hubRateLimit } from '../[...path]/hubRateLimit';
import { readOverviewText } from '../tracker-overview/trackerOverviewBody';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';

export type TasksProjectionPlatformEnv = App.Platform['env'];
const taskStatus = z.enum(['open', 'active', 'blocked', 'waiting', 'done', 'paused', 'cancelled']);
const projectedTask = z.strictObject({
	id: z.string().trim().min(1).max(200),
	title: z.string().trim().min(1).max(300),
	status: taskStatus,
	project: z.string().trim().min(1).max(120).nullable().optional(),
	assignedAgent: z.string().trim().min(1).max(160).nullable().optional(),
	assignedAt: z.number().int().nonnegative().nullable().optional(),
	latestNote: z.string().trim().max(2000).nullable().optional(),
	latestNoteAt: z.number().int().nonnegative().nullable().optional(),
	updatedAt: z.number().int().nonnegative()
});
const projectionBody = z.strictObject({
	mode: z.enum(['upsert', 'replace']).default('replace'),
	tasks: z.array(projectedTask).max(500)
});

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });

function isNativePublisher(session: { kind: string; resource: string }): boolean {
	return session.kind === 'native' && session.resource === 'projects';
}

export async function handleTasksProjection(
	request: Request,
	platformEnv?: TasksProjectionPlatformEnv,
	now = Date.now()
): Promise<Response> {
	if (request.method !== 'PUT') return json({ error: 'method-not-allowed' }, 405);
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
		if (!isNativePublisher(session)) return json({ error: 'forbidden' }, 403);
		if (!config.DB) return json({ error: 'unavailable' }, 503);
		const text = await readOverviewText(request);
		const payload = projectionBody.parse(JSON.parse(text) as unknown);
		const result = await TasksData.ingestTasksProjection(config.DB, session.actor.id, payload, now);
		return json(result, 200);
	} catch (error) {
		return projectionFailure(error);
	}
}

function projectionFailure(error: unknown): Response {
	if (error instanceof z.ZodError || error instanceof SyntaxError)
		return json({ error: 'invalid-input' }, 400);
	const response = hubHttpFailure(error);
	response.headers.set('Cache-Control', 'private, no-store');
	return response;
}

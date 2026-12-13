// @harness-generated tasks-api-v1
import { executeReadTasks } from '../../../../../../output/built-factories/ReadTasks/steps/read-tasks/read-tasks';
import { executeReadTaskDetail } from '../../../../../../output/built-factories/ReadTaskDetail/steps/read-task-detail/read-task-detail';
import { executeControlTask } from '../../../../../../output/built-factories/ControlTask/steps/control-task/control-task';
import { executeOpenTaskChat } from '../../../../../../output/built-factories/OpenTaskChat/steps/open-task-chat/open-task-chat';
import { taskDataAdapter } from './tasksDataAdapter';
import { env } from '$env/dynamic/private';
import { z } from 'zod';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import { readOverviewText } from '../tracker-overview/trackerOverviewBody';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { hubRateLimit } from '../[...path]/hubRateLimit';

export type TasksRoute = 'list' | 'detail' | 'control' | 'chat';
export type TasksPlatformEnv = App.Platform['env'];
const action = z.enum(['pause', 'resume', 'cancel', 'retry']);
const requestId = z.string().trim().min(1).max(160);
const chatBody = z.object({ message: z.string().trim().min(1).max(2000), requestId });
const controlBody = z.object({ action, requestId });
const json = (value: unknown, status = 200) =>
	Response.json(value, {
		status,
		headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
	});

async function handleOperation(
	request: Request,
	route: TasksRoute,
	id: string | undefined,
	d1: ReturnType<typeof taskDataAdapter>
): Promise<Response> {
	if (route === 'list') {
		if (request.method !== 'GET') return json({ error: 'method-not-allowed' }, 405);
		const params = new URL(request.url).searchParams;
		const limit = params.has('limit') ? Number(params.get('limit')) : undefined;
		if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100))
			return json({ error: 'invalid-input' }, 400);
		return json(
			await executeReadTasks(
				{
					cursor: params.get('cursor') ?? undefined,
					limit,
					status: params.get('status') ?? undefined
				},
				{ d1 }
			)
		);
	}
	if (!id || id.length > 200) return json({ error: 'invalid-input' }, 400);
	if (route === 'detail' && request.method === 'GET')
		return json(await executeReadTaskDetail({ taskId: id }, { d1 }));
	if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
	const text = await readOverviewText(request, 16384);
	const value: unknown = JSON.parse(text);
	if (route === 'control')
		return json(await executeControlTask({ taskId: id, ...controlBody.parse(value) }, { d1 }), 202);
	return json(await executeOpenTaskChat({ taskId: id, ...chatBody.parse(value) }, { d1 }), 202);
}

export async function handleTasks(
	request: Request,
	route: TasksRoute,
	id: string | undefined,
	platformEnv?: TasksPlatformEnv
): Promise<Response> {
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
		return await handleOperation(request, route, id, taskDataAdapter(config.DB, session.actor.id));
	} catch (error) {
		return taskFailure(error);
	}
}

function taskFailure(error: unknown): Response {
	if (error instanceof z.ZodError || error instanceof SyntaxError)
		return json({ error: 'invalid-input' }, 400);
	const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
	if (code === 'NOT_FOUND') return json({ error: 'not-found' }, 404);
	if (code === 'STALE_ASSIGNMENT' || code === 'CONFLICT') return json({ error: 'conflict' }, 409);
	if (code === 'invalid-input' || code === 'invalid-request')
		return json({ error: 'invalid-input' }, 400);
	const response = hubHttpFailure(error);
	response.headers.set('Cache-Control', 'private, no-store');
	return response;
}

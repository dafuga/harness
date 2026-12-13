// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { ExpectedCliError } from '../../../core/errors';
import { tasksApiClientSource } from './tasksApiClientSource';
import { tasksApiRouteSource, verifyTasksApiSteps } from './tasksApiRouteSource';
import { tasksDataSource } from './tasksProjectionDataSource';
import {
	TASKS_PROJECTION_HANDLER_PATH,
	TASKS_PROJECTION_ROUTE_PATH,
	tasksProjectionEndpointSource,
	tasksProjectionHandlerSource
} from './tasksProjectionRouteSource';
import {
	TASKS_DATA_PATH,
	TASKS_MIGRATION_PATH,
	tasksMigrationSql,
	verifyTasksDataSpecs
} from './tasksProjectionSchema';

const operations = [
	['ReadTasks', 'read-tasks', 'GET /api/tasks'],
	['ReadTaskDetail', 'read-task-detail', 'GET /api/tasks/:id'],
	['ControlTask', 'control-task', 'POST /api/tasks/:id/control'],
	['OpenTaskChat', 'open-task-chat', 'POST /api/tasks/:id/chat']
] as const;
const tsMarker = '// @harness-generated tasks-api-v1';
const sqlMarker = '-- @harness-generated tasks-api-v1';

export interface TasksApiAssembly {
	status: 'ready' | 'blocked';
	files: string[];
	reason?: string;
}

export function isTasksApiFactory(name: string): boolean {
	return operations.some(([factory]) => factory === name);
}

function modulePath(root: string, factory: string, step: string): string {
	return join(root, 'output/built-factories', factory, 'steps', step, `${step}.ts`);
}

function relativeImport(fromFile: string, target: string): string {
	const path = relative(dirname(fromFile), target).split(sep).join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

function markerFor(path: string): string {
	return path.endsWith('.sql') ? sqlMarker : tsMarker;
}

function assertGeneratedOrMissing(root: string, files: { path: string; content: string }[]): void {
	for (const file of files) {
		const current = resolve(root, file.path);
		if (existsSync(current) && !readFileSync(current, 'utf8').startsWith(markerFor(file.path)))
			throw new ExpectedCliError(`Refusing to replace ungenerated Tasks API source: ${file.path}`);
	}
}

async function writeGenerated(
	root: string,
	file: { path: string; content: string }
): Promise<string> {
	const current = resolve(root, file.path);
	const raw = `${markerFor(file.path)}\n${file.content.trim()}\n`;
	const source = file.path.endsWith('.sql')
		? raw
		: await format(raw, { ...((await resolveConfig(current)) ?? {}), filepath: current });
	mkdirSync(dirname(current), { recursive: true });
	writeFileSync(current, source);
	return file.path;
}

function operationImports(root: string, route: string): string {
	return operations
		.map(([factory, step]) => {
			const rel = relativeImport(resolve(root, route), modulePath(root, factory, step));
			return `import { execute${factory} } from '${rel.replace(/\.ts$/, '')}';`;
		})
		.join('\n');
}

function taskDataAdapterSource(root: string): string {
	const route = 'packages/hub/src/routes/api/tasks/tasksDataAdapter.ts';
	const data = relativeImport(resolve(root, route), resolve(root, TASKS_DATA_PATH)).replace(
		/\.ts$/,
		''
	);
	return `${operationImports(root, route)}
import * as TasksData from '${data}';
import type { HubEnv } from '../../../configs/development-tooling/hubEnvConfig.types';

export type TaskDataCall = (action: string, input: Record<string, unknown>) => Promise<Record<string, unknown>>;
type TaskDatabase = NonNullable<HubEnv['DB']>;
const asRecord = async <T extends object>(result: Promise<T>): Promise<Record<string, unknown>> => await result as unknown as Record<string, unknown>;
export function taskDataAdapter(db: TaskDatabase, ownerId: string): TaskDataCall {
	return async (_action, input) => {
		switch (input.operation) {
			case 'ReadTasks': return executeReadTasks(input, { d1: (_op, request) => asRecord(TasksData.listTasks(db, ownerId, { cursor: request.cursor as string | undefined, limit: request.limit as number | undefined, status: request.status as string | undefined })) });
			case 'ReadTaskDetail': return executeReadTaskDetail(input, { d1: (_op, request) => asRecord(TasksData.readTask(db, ownerId, request.taskId as string)) });
			case 'ControlTask': return executeControlTask(input, { d1: (_op, request) => asRecord(TasksData.requestTaskControl(db, ownerId, request.taskId as string, request.action as Parameters<typeof TasksData.requestTaskControl>[3], request.requestId as string)) });
			case 'OpenTaskChat': return executeOpenTaskChat(input, { d1: (_op, request) => asRecord(TasksData.openTaskChat(db, ownerId, request.taskId as string, request.message as string, request.requestId as string)) });
			default: throw new Error('Unsupported TasksData operation');
		}
	};
}`;
}

function apiHandlerBody(): string {
	return `export type TasksRoute = 'list' | 'detail' | 'control' | 'chat';
export type TasksPlatformEnv = App.Platform['env'];
const action = z.enum(['pause', 'resume', 'cancel', 'retry']);
const requestId = z.string().trim().min(1).max(160);
const chatBody = z.object({ message: z.string().trim().min(1).max(2000), requestId });
const controlBody = z.object({ action, requestId });
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });

async function handleOperation(request: Request, route: TasksRoute, id: string | undefined, d1: ReturnType<typeof taskDataAdapter>): Promise<Response> {
	if (route === 'list') {
		if (request.method !== 'GET') return json({ error: 'method-not-allowed' }, 405);
		const params = new URL(request.url).searchParams;
		const limit = params.has('limit') ? Number(params.get('limit')) : undefined;
		if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100)) return json({ error: 'invalid-input' }, 400);
		return json(await executeReadTasks({ cursor: params.get('cursor') ?? undefined, limit, status: params.get('status') ?? undefined }, { d1 }));
	}
	if (!id || id.length > 200) return json({ error: 'invalid-input' }, 400);
	if (route === 'detail' && request.method === 'GET') return json(await executeReadTaskDetail({ taskId: id }, { d1 }));
	if (request.method !== 'POST') return json({ error: 'method-not-allowed' }, 405);
	const text = await readOverviewText(request, 16384);
	const value: unknown = JSON.parse(text);
	if (route === 'control') return json(await executeControlTask({ taskId: id, ...controlBody.parse(value) }, { d1 }), 202);
	return json(await executeOpenTaskChat({ taskId: id, ...chatBody.parse(value) }, { d1 }), 202);
}

export async function handleTasks(request: Request, route: TasksRoute, id: string | undefined, platformEnv?: TasksPlatformEnv): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platformEnv });
	try {
		const limited = await hubRateLimit({ request, db: config.DB, secret: config.HARNESS_SESSION_SECRET, ip: request.headers.get('CF-Connecting-IP') ?? undefined });
		if (limited) return limited;
		const session = await overviewSessions(config)?.resolve(request);
		if (!session) return json({ error: 'session-required' }, 401);
		if (!config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID || session.actor.id !== config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID) return json({ error: 'forbidden' }, 403);
		if (!config.DB) return json({ error: 'unavailable' }, 503);
		return await handleOperation(request, route, id, taskDataAdapter(config.DB, session.actor.id));
	} catch (error) { return taskFailure(error); }
}

function taskFailure(error: unknown): Response {
	if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: 'invalid-input' }, 400);
	const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
	if (code === 'NOT_FOUND') return json({ error: 'not-found' }, 404);
	if (code === 'STALE_ASSIGNMENT' || code === 'CONFLICT') return json({ error: 'conflict' }, 409);
	if (code === 'invalid-input' || code === 'invalid-request') return json({ error: 'invalid-input' }, 400);
	const response = hubHttpFailure(error);
	response.headers.set('Cache-Control', 'private, no-store');
	return response;
}`;
}

function apiHandler(root: string): string {
	const route = 'packages/hub/src/routes/api/tasks/handleTasks.ts';
	const adapter = relativeImport(
		resolve(root, route),
		resolve(root, 'packages/hub/src/routes/api/tasks/tasksDataAdapter.ts')
	).replace(/\.ts$/, '');
	return `${operationImports(root, route)}
import { taskDataAdapter } from '${adapter}';
import { env } from '$env/dynamic/private';
import { z } from 'zod';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import { readOverviewText } from '../tracker-overview/trackerOverviewBody';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { hubRateLimit } from '../[...path]/hubRateLimit';

${apiHandlerBody()}`;
}

function missingTaskArtifacts(root: string): string[] {
	return operations.flatMap(([factory, step]) =>
		existsSync(modulePath(root, factory, step)) ? [] : [`${factory}.${step}`]
	);
}

function assembledSources(root: string): { path: string; content: string }[] {
	const r = 'packages/hub/src/routes/api/tasks';
	return [
		{ path: TASKS_MIGRATION_PATH, content: tasksMigrationSql() },
		{ path: TASKS_DATA_PATH, content: tasksDataSource() },
		{ path: TASKS_PROJECTION_HANDLER_PATH, content: tasksProjectionHandlerSource(root) },
		{ path: TASKS_PROJECTION_ROUTE_PATH, content: tasksProjectionEndpointSource() },
		{ path: `${r}/handleTasks.ts`, content: apiHandler(root) },
		{ path: `${r}/tasksDataAdapter.ts`, content: taskDataAdapterSource(root) },
		{ path: `${r}/+server.ts`, content: tasksApiRouteSource('./handleTasks', 'list', 'GET') },
		{
			path: `${r}/[taskId]/+server.ts`,
			content: tasksApiRouteSource('../handleTasks', 'detail', 'GET')
		},
		{
			path: `${r}/[taskId]/control/+server.ts`,
			content: tasksApiRouteSource('../../handleTasks', 'control', 'POST')
		},
		{
			path: `${r}/[taskId]/chat/+server.ts`,
			content: tasksApiRouteSource('../../handleTasks', 'chat', 'POST')
		},
		{
			path: 'packages/hub/src/components/projects-sessions/tasksClient.ts',
			content: tasksApiClientSource()
		}
	];
}

/** Emit the owner-scoped D1 migration, TasksData, Tracker projection route, and Tasks API routes. */
export async function assembleTasksApi(root: string): Promise<TasksApiAssembly> {
	const missing = missingTaskArtifacts(root);
	if (missing.length)
		return {
			status: 'blocked',
			files: [],
			reason: `Missing built task operations: ${missing.join(', ')}`
		};
	const invalid = verifyTasksApiSteps(root, operations);
	if (invalid) return { status: 'blocked', files: [], reason: invalid };
	verifyTasksDataSpecs(root);
	const sources = assembledSources(root);
	assertGeneratedOrMissing(root, sources);
	const files = await Promise.all(sources.map((file) => writeGenerated(root, file)));
	return { status: 'ready', files };
}

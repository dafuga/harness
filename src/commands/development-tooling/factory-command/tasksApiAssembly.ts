// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { ExpectedCliError } from '../../../core/errors';
import { tasksApiClientSource } from './tasksApiClientSource';
import { tasksApiRouteSource, verifyTasksApiSteps } from './tasksApiRouteSource';

const operations = [
	['ReadTasks', 'read-tasks', 'GET /api/tasks'],
	['ReadTaskDetail', 'read-task-detail', 'GET /api/tasks/:id'],
	['ControlTask', 'control-task', 'POST /api/tasks/:id/control'],
	['OpenTaskChat', 'open-task-chat', 'POST /api/tasks/:id/chat']
] as const;
const marker = '// @harness-generated tasks-api-v1';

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

function assertGeneratedOrMissing(root: string, files: { path: string; content: string }[]): void {
	for (const file of files) {
		const current = resolve(root, file.path);
		if (existsSync(current) && !readFileSync(current, 'utf8').startsWith(marker))
			throw new ExpectedCliError(`Refusing to replace ungenerated Tasks API source: ${file.path}`);
	}
}

async function writeGenerated(
	root: string,
	file: { path: string; content: string }
): Promise<string> {
	const current = resolve(root, file.path);
	const config = (await resolveConfig(current)) ?? {};
	const source = await format(`${marker}\n${file.content.trim()}\n`, {
		...config,
		filepath: current
	});
	mkdirSync(dirname(current), { recursive: true });
	writeFileSync(current, source);
	return file.path;
}

function apiOperationImports(root: string): string {
	const route = 'packages/hub/src/routes/api/tasks/handleTasks.ts';
	const imports = operations
		.map(([factory, step]) => {
			const rel = relativeImport(resolve(root, route), modulePath(root, factory, step));
			return `import { execute${factory} } from '${rel.replace(/\.ts$/, '')}';`;
		})
		.join('\n');
	return imports;
}

function taskDataAdapterSource(root: string): string {
	const route = 'packages/hub/src/routes/api/tasks/tasksDataAdapter.ts';
	const imports = operations
		.map(([factory, step]) => {
			const rel = relativeImport(resolve(root, route), modulePath(root, factory, step));
			return `import { execute${factory} } from '${rel.replace(/\.ts$/, '')}';`;
		})
		.join('\n');
	const data = relativeImport(
		resolve(root, route),
		resolve(root, 'packages/hub/src/lib/data/TasksData.ts')
	).replace(/\.ts$/, '');
	return `${imports}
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

function apiHandlerHeader(root: string): string {
	const route = 'packages/hub/src/routes/api/tasks/handleTasks.ts';
	const adapter = relativeImport(
		resolve(root, route),
		resolve(root, 'packages/hub/src/routes/api/tasks/tasksDataAdapter.ts')
	).replace(/\.ts$/, '');
	return `${apiOperationImports(root)}
import { taskDataAdapter } from '${adapter}';
import { env } from '$env/dynamic/private';
import { z } from 'zod';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import type { HubEnv } from '../../../configs/development-tooling/hubEnvConfig.types';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';
import { readOverviewText } from '../tracker-overview/trackerOverviewBody';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { hubRateLimit } from '../[...path]/hubRateLimit';

export type TasksRoute = 'list' | 'detail' | 'control' | 'chat';
const action = z.enum(['pause', 'resume', 'cancel', 'retry']);
const requestId = z.string().trim().min(1).max(160);
const chatBody = z.object({ message: z.string().trim().min(1).max(2000), requestId });
const controlBody = z.object({ action, requestId });
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
`;
}

function apiHandlerDispatch(): string {
	return `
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
		if (route === 'control') {
			const body = controlBody.parse(value);
			return json(await executeControlTask({ taskId: id, ...body }, { d1 }), 202);
		}
		const body = chatBody.parse(value);
		return json(await executeOpenTaskChat({ taskId: id, ...body }, { d1 }), 202);
}
`;
}

function apiHandlerFailure(): string {
	return `
export async function handleTasks(request: Request, route: TasksRoute, id: string | undefined, platformEnv?: Partial<HubEnv>): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platformEnv });
	try {
		const limited = await hubRateLimit({ request, db: config.DB, secret: config.HARNESS_SESSION_SECRET, ip: request.headers.get('CF-Connecting-IP') ?? undefined });
		if (limited) return limited;
		const session = await overviewSessions(config)?.resolve(request);
		if (!session) return json({ error: 'session-required' }, 401);
		if (!config.DB) return json({ error: 'unavailable' }, 503);
		return await handleOperation(request, route, id, taskDataAdapter(config.DB, session.actor.id));
	} catch (error) { return taskFailure(error); }
}

function taskFailure(error: unknown): Response {
	if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: 'invalid-input' }, 400);
	const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
	if (code === 'NOT_FOUND') return json({ error: 'not-found' }, 404);
	if (code === 'invalid-input' || code === 'invalid-request') return json({ error: 'invalid-input' }, 400);
	const response = hubHttpFailure(error);
	response.headers.set('Cache-Control', 'private, no-store');
	return response;
}
`;
}

function apiHandler(root: string): string {
	return [apiHandlerHeader(root), apiHandlerDispatch(), apiHandlerFailure()].join('\n');
}

function missingTaskArtifacts(root: string): string[] {
	const missing = [
		...operations.flatMap(([factory, step]) => {
			const file = modulePath(root, factory, step);
			return existsSync(file) ? [] : [`${factory}.${step}`];
		}),
		...(existsSync(join(root, 'packages/hub/src/lib/data/TasksData.ts')) ? [] : ['TasksData'])
	];
	return missing;
}

/** Emit the real Tasks API only when all four approved operation steps and TasksData exist. */
export async function assembleTasksApi(root: string): Promise<TasksApiAssembly> {
	const missing = missingTaskArtifacts(root);
	if (missing.length)
		return {
			status: 'blocked',
			files: [],
			reason: `Missing built task operations or data module: ${missing.join(', ')}`
		};
	const invalid = verifyTasksApiSteps(root, operations);
	if (invalid) return { status: 'blocked', files: [], reason: invalid };
	const sources = [
		{ path: 'packages/hub/src/routes/api/tasks/handleTasks.ts', content: apiHandler(root) },
		{
			path: 'packages/hub/src/routes/api/tasks/tasksDataAdapter.ts',
			content: taskDataAdapterSource(root)
		},
		{
			path: 'packages/hub/src/routes/api/tasks/+server.ts',
			content: tasksApiRouteSource('./handleTasks', 'list', 'GET')
		},
		{
			path: 'packages/hub/src/routes/api/tasks/[taskId]/+server.ts',
			content: tasksApiRouteSource('../handleTasks', 'detail', 'GET')
		},
		{
			path: 'packages/hub/src/routes/api/tasks/[taskId]/control/+server.ts',
			content: tasksApiRouteSource('../../handleTasks', 'control', 'POST')
		},
		{
			path: 'packages/hub/src/routes/api/tasks/[taskId]/chat/+server.ts',
			content: tasksApiRouteSource('../../handleTasks', 'chat', 'POST')
		},
		{
			path: 'packages/hub/src/components/projects-sessions/tasksClient.ts',
			content: tasksApiClientSource()
		}
	];
	assertGeneratedOrMissing(root, sources);
	const files = await Promise.all(sources.map((file) => writeGenerated(root, file)));
	return { status: 'ready', files };
}

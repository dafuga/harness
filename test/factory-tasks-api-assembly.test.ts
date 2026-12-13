import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { assembleTasksApi } from '../src/commands/development-tooling/factory-command/tasksApiAssembly';

async function fixtureRoot(run: (root: string) => void | Promise<void>) {
	const root = mkdtempSync(join(tmpdir(), 'tasks-api-assembly-'));
	try {
		for (const [factory, step] of [
			['ReadTasks', 'read-tasks'],
			['ReadTaskDetail', 'read-task-detail'],
			['ControlTask', 'control-task'],
			['OpenTaskChat', 'open-task-chat']
		]) {
			const dir = join(root, 'output/built-factories', factory, 'steps', step);
			mkdirSync(dir, { recursive: true });
			writeFileSync(
				join(dir, `${step}.ts`),
				`export async function execute${factory}() { return {}; }`
			);
		}
		await run(root);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test('waits until all four operation factories exist', async () => {
	const root = mkdtempSync(join(tmpdir(), 'tasks-api-incomplete-'));
	try {
		expect(await assembleTasksApi(root)).toMatchObject({
			status: 'blocked',
			reason: expect.stringContaining('ReadTasks.read-tasks')
		});
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

function assertPlatformEnvType(source: string): void {
	expect(source).toMatch(/PlatformEnv = App[.]Platform\[['"]env['"]\]/);
	expect(source).toContain('hubEnvConfig(');
}

function assertGeneratedHandlers(byPath: Map<string, string>): void {
	const projection = byPath.get('packages/hub/src/routes/api/tasks/handleTasksProjection.ts') ?? '';
	expect(projection).toContain('overviewSessions(config)');
	expect(projection).toContain(
		'session.actor.id !== config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID'
	);
	expect(projection).toMatch(
		/session\.kind\s*===\s*['"]native['"]\s*&&\s*session\.resource\s*===\s*['"]projects['"]/
	);
	expect(projection).toMatch(
		/TasksData\.ingestTasksProjection\(\s*config\.DB,\s*session\.actor\.id/
	);
	expect(projection).toContain('z.strictObject');
	assertPlatformEnvType(projection);

	const handler = byPath.get('packages/hub/src/routes/api/tasks/handleTasks.ts') ?? '';
	expect(handler).toContain('overviewSessions(config)');
	expect(handler).toContain('session.actor.id !== config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID');
	assertPlatformEnvType(handler);
	expect(handler).toContain('executeReadTasks');
	expect(handler).toContain('executeReadTaskDetail');
	expect(handler).toContain('executeControlTask');
	expect(handler).toContain('executeOpenTaskChat');
	for (const action of ['pause', 'resume', 'cancel', 'retry']) expect(handler).toContain(action);
	expect(handler).toContain('session.actor.id');
	expect(handler).toMatch(/code\s*===\s*['"]STALE_ASSIGNMENT['"]/);
}

test('generates owner-scoped migration, TasksData, projection route, API routes, and client', async () => {
	await fixtureRoot(async (root) => {
		const result = await assembleTasksApi(root);
		expect(result.status).toBe('ready');
		expect(result.files).toHaveLength(11);

		const byPath = new Map(
			result.files.map((file) => [file, readFileSync(join(root, file), 'utf8')])
		);
		const migration = byPath.get('packages/hub/db/migrations/0011-hub-tasks.sql') ?? '';
		expect(migration).toContain('CREATE TABLE IF NOT EXISTS hub_tasks');
		expect(migration).toContain('PRIMARY KEY (owner_id, id)');
		expect(migration).toContain('CREATE TABLE IF NOT EXISTS hub_task_control');
		expect(migration).toContain('PRIMARY KEY (owner_id, request_id)');

		const dataModule = byPath.get('packages/hub/src/lib/data/TasksData.ts') ?? '';
		expect(dataModule).toContain('export async function listTasks');
		expect(dataModule).toContain('export async function readTask');
		expect(dataModule).toContain('export async function requestTaskControl');
		expect(dataModule).toContain('export async function openTaskChat');
		expect(dataModule).toContain('export async function ingestTasksProjection');

		assertGeneratedHandlers(byPath);

		const adapter = byPath.get('packages/hub/src/routes/api/tasks/tasksDataAdapter.ts') ?? '';
		expect(adapter).toContain('TasksData.listTasks(db, ownerId');
		expect(adapter).not.toMatch(/ownerId\s*[:,)]\s*input\./);

		const client = byPath.get('packages/hub/src/components/projects-sessions/tasksClient.ts') ?? '';
		for (const path of ['/api/tasks', '/control', '/chat']) expect(client).toContain(path);
		expect(client).toContain('ReturnType<typeof TasksData.readTask>');

		// Idempotent re-generation succeeds for already-generated files.
		expect((await assembleTasksApi(root)).status).toBe('ready');
	});
});

test('refuses to replace ungenerated Tasks API routes, TasksData, or migration SQL', async () => {
	await fixtureRoot(async (root) => {
		const route = join(root, 'packages/hub/src/routes/api/tasks/+server.ts');
		mkdirSync(join(root, 'packages/hub/src/routes/api/tasks'), { recursive: true });
		writeFileSync(route, 'export const GET = () => new Response();');
		await expect(assembleTasksApi(root)).rejects.toThrow(
			/Refusing to replace ungenerated Tasks API source/
		);
		expect(readFileSync(route, 'utf8')).toContain('new Response');
		rmSync(route);

		const migration = join(root, 'packages/hub/db/migrations/0011-hub-tasks.sql');
		mkdirSync(join(root, 'packages/hub/db/migrations'), { recursive: true });
		writeFileSync(migration, 'CREATE TABLE custom_tasks (id TEXT);');
		await expect(assembleTasksApi(root)).rejects.toThrow(
			/Refusing to replace ungenerated Tasks API source: packages\/hub\/db\/migrations\/0011-hub-tasks\.sql/
		);
		expect(readFileSync(migration, 'utf8')).toContain('custom_tasks');
	});
});

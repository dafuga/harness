import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { openSqlite } from '../src/adapters/development-tooling/openSqlite';
import { assembleTasksApi } from '../src/commands/development-tooling/factory-command/tasksApiAssembly';
import { tasksDataSource } from '../src/commands/development-tooling/factory-command/tasksProjectionDataSource';
import {
	hubHomeChatSchema,
	TASKS_DATA_PATH,
	tasksMigrationSql,
	verifyTasksDataSpecs
} from '../src/commands/development-tooling/factory-command/tasksProjectionSchema';
import type { SqliteValue } from '../src/core/development-tooling/sqliteTypes';

type D1Like = ReturnType<typeof createSqliteD1>['db'];
type ControlAction = 'pause' | 'resume' | 'cancel' | 'retry';
type ControlArgs = [D1Like, string, string, ControlAction, string, number?];
type ChatArgs = [D1Like, string, string, string, string, number?];
type TaskListRes = { tasks: { id: string; title: string }[]; nextCursor: string | null };
type TaskDetailRes = { task: { id: string; title: string }; latestNote: { text: string } | null };
type SyncPayload = { mode: 'upsert' | 'replace'; tasks: Record<string, unknown>[] };

interface TasksDataMod {
	listTasks: (
		db: D1Like,
		ownerId: string,
		query?: { cursor?: string; limit?: number; status?: string }
	) => Promise<TaskListRes>;
	readTask: (db: D1Like, ownerId: string, taskId: string) => Promise<TaskDetailRes>;
	requestTaskControl: (
		...args: ControlArgs
	) => Promise<{ receipt: { requestId: string; taskId: string; action: string; status: string } }>;
	openTaskChat: (
		...args: ChatArgs
	) => Promise<{ receipt: { requestId: string; taskId: string; status: string } }>;
	ingestTasksProjection: (
		db: D1Like,
		ownerId: string,
		payload: SyncPayload,
		now?: number
	) => Promise<{ synced: number; removed: number; syncedAt: number }>;
}

function createSqliteD1() {
	const sqlite = openSqlite(':memory:');
	sqlite.exec(tasksMigrationSql());
	const schema = hubHomeChatSchema().schemaSource;
	if (!schema) throw Error('Missing Hub chat schema');
	sqlite.exec(schema);
	const db = {
		prepare(sql: string) {
			let args: SqliteValue[] = [];
			const stmt = {
				bind(...values: SqliteValue[]) {
					args = values;
					return stmt;
				},
				async all<T>() {
					return { results: sqlite.prepare(sql).all(...args) as T[] };
				},
				async first<T>() {
					return (sqlite.prepare(sql).get(...args) as T | undefined) ?? null;
				},
				async run() {
					return { meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } };
				}
			};
			return stmt;
		}
	};
	return { db, close: () => sqlite.close() };
}

function loadGeneratedTasksData(code: string): TasksDataMod {
	const { outputText } = ts.transpileModule(code, {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
	});
	const exportsObj: Record<string, unknown> = {};
	new Function('exports', outputText)(exportsObj);
	return exportsObj as unknown as TasksDataMod;
}

async function seedOwners(mod: TasksDataMod, db: D1Like, t0: number) {
	const ownerATasks = [
		{
			id: 't-1',
			title: 'Owner A Task 1',
			status: 'active',
			assignedAgent: 'agent-1',
			assignedAt: t0 - 1000,
			latestNote: 'Working on it',
			latestNoteAt: t0 - 500,
			updatedAt: t0
		},
		{ id: 't-2', title: 'Owner A Unassigned', status: 'open', updatedAt: t0 - 1000 }
	];
	const ownerBTasks = [{ id: 't-1', title: 'Owner B Task 1', status: 'open', updatedAt: t0 }];
	await mod.ingestTasksProjection(db, 'owner-a', { mode: 'replace', tasks: ownerATasks }, t0);
	await mod.ingestTasksProjection(db, 'owner-b', { mode: 'replace', tasks: ownerBTasks }, t0);
}

async function assertControlAndChat(mod: TasksDataMod, db: D1Like, t0: number) {
	const ctrl = await mod.requestTaskControl(db, 'owner-a', 't-1', 'pause', 'req-1', t0 + 1000);
	expect(ctrl.receipt).toMatchObject({
		requestId: 'req-1',
		taskId: 't-1',
		action: 'pause',
		status: 'queued'
	});
	const replay = await mod.requestTaskControl(db, 'owner-a', 't-1', 'pause', 'req-1', t0 + 2000);
	expect(replay.receipt.requestId).toBe('req-1');
	await expect(
		mod.requestTaskControl(db, 'owner-a', 't-1', 'cancel', 'req-1', t0 + 2000)
	).rejects.toMatchObject({ code: 'CONFLICT' });
	await expect(
		mod.requestTaskControl(db, 'owner-a', 't-2', 'pause', 'req-2', t0 + 1000)
	).rejects.toMatchObject({ code: 'STALE_ASSIGNMENT' });
	await expect(
		mod.requestTaskControl(db, 'owner-a', 't-1', 'pause', 'req-stale', t0 + 20 * 60 * 1000)
	).rejects.toMatchObject({ code: 'STALE_ASSIGNMENT' });
	const chat = await mod.openTaskChat(db, 'owner-a', 't-1', 'Status update?', 'chat-1', t0 + 1000);
	expect(chat.receipt).toMatchObject({ requestId: 'chat-1', taskId: 't-1', status: 'queued' });
	await expect(
		mod.openTaskChat(db, 'owner-b', 't-1', 'Cross-owner chat', 'chat-2', t0 + 1000)
	).rejects.toMatchObject({ code: 'STALE_ASSIGNMENT' });
}

test('verifyTasksDataSpecs validates every TasksData SQL statement via prepareDataModule', () => {
	const root = mkdtempSync(join(tmpdir(), 'tasks-specs-'));
	try {
		expect(verifyTasksDataSpecs(root)).toBe(11);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('generated TypeScript files parse cleanly and contain no ORM, host calls, or mock fallbacks', async () => {
	const root = mkdtempSync(join(tmpdir(), 'tasks-ast-'));
	try {
		const factories = [
			['ReadTasks', 'read-tasks'],
			['ReadTaskDetail', 'read-task-detail'],
			['ControlTask', 'control-task'],
			['OpenTaskChat', 'open-task-chat']
		] as const;
		for (const [factory, step] of factories) {
			const dir = join(root, 'output/built-factories', factory, 'steps', step);
			mkdirSync(dir, { recursive: true });
			writeFileSync(
				join(dir, `${step}.ts`),
				`export async function execute${factory}() { return {}; }`
			);
		}
		const result = await assembleTasksApi(root);
		expect(result.status).toBe('ready');
		for (const rel of result.files.filter((f) => f.endsWith('.ts'))) {
			const code = readFileSync(join(root, rel), 'utf8');
			const source = ts.createSourceFile(rel, code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
			const diagnostics = (source as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] })
				.parseDiagnostics;
			expect(diagnostics, `Syntax error in ${rel}`).toHaveLength(0);
			expect(code).not.toMatch(/personalMockFixtures|mockData|HARNESS_SPEECH_MOCK/);
		}
		const dataCode = readFileSync(join(root, TASKS_DATA_PATH), 'utf8');
		expect(dataCode).not.toMatch(/\b(?:db\.exec|node:|process\.env|fetch\s*\()/);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('generated TasksData isolates owners, prevents cross-owner writes, and enforces fresh assignment', async () => {
	const mod = loadGeneratedTasksData(tasksDataSource());
	const d1 = createSqliteD1();
	const t0 = 1_700_000_000_000;
	try {
		await seedOwners(mod, d1.db, t0);
		expect((await mod.readTask(d1.db, 'owner-a', 't-1')).task.title).toBe('Owner A Task 1');
		expect((await mod.readTask(d1.db, 'owner-b', 't-1')).task.title).toBe('Owner B Task 1');
		await expect(mod.readTask(d1.db, 'owner-b', 't-2')).rejects.toMatchObject({
			code: 'NOT_FOUND'
		});
		const page1 = await mod.listTasks(d1.db, 'owner-a', { limit: 1 });
		expect(page1.tasks.map((t) => t.id)).toEqual(['t-1']);
		expect(page1.nextCursor).toBe(`${t0}:t-1`);
		const page2 = await mod.listTasks(d1.db, 'owner-a', { limit: 1, cursor: page1.nextCursor! });
		expect(page2.tasks.map((t) => t.id)).toEqual(['t-2']);
		expect(page2.nextCursor).toBeNull();
		await assertControlAndChat(mod, d1.db, t0);
		const update = [{ id: 't-1', title: 'Owner A Updated', status: 'done', updatedAt: t0 + 5000 }];
		const replaced = await mod.ingestTasksProjection(
			d1.db,
			'owner-a',
			{ mode: 'replace', tasks: update },
			t0 + 5000
		);
		expect(replaced).toEqual({ synced: 1, removed: 1, syncedAt: t0 + 5000 });
		await expect(mod.readTask(d1.db, 'owner-a', 't-2')).rejects.toMatchObject({
			code: 'NOT_FOUND'
		});
		expect((await mod.readTask(d1.db, 'owner-b', 't-1')).task.title).toBe('Owner B Task 1');
	} finally {
		d1.close();
	}
});

// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { prepareDataModule } from './factoryRunDataModule';
import type {
	DataModuleColumn,
	DataModuleParam,
	DataModuleSchema
} from './factoryRunDataModule.types';

export const TASKS_MIGRATION_PATH = 'packages/hub/db/migrations/0011-hub-tasks.sql';
export const TASKS_DATA_PATH = 'packages/hub/src/lib/data/TasksData.ts';

const HUB_TASKS_DDL = [
	'CREATE TABLE IF NOT EXISTS hub_tasks (',
	'	owner_id TEXT NOT NULL,',
	'	id TEXT NOT NULL,',
	'	title TEXT NOT NULL,',
	"	status TEXT NOT NULL CHECK (status IN ('open', 'active', 'blocked', 'waiting', 'done', 'paused', 'cancelled')),",
	'	project TEXT,',
	'	assigned_agent TEXT,',
	'	assigned_at INTEGER,',
	'	latest_note TEXT,',
	'	latest_note_at INTEGER,',
	'	updated_at INTEGER NOT NULL,',
	'	synced_at INTEGER NOT NULL,',
	'	PRIMARY KEY (owner_id, id)',
	');',
	'CREATE INDEX IF NOT EXISTS hub_tasks_owner_updated ON hub_tasks (owner_id, updated_at DESC, id DESC);',
	'CREATE INDEX IF NOT EXISTS hub_tasks_owner_status ON hub_tasks (owner_id, status, updated_at DESC, id DESC);'
].join('\n');

const HUB_TASK_CONTROL_DDL = [
	'CREATE TABLE IF NOT EXISTS hub_task_control (',
	'	owner_id TEXT NOT NULL,',
	'	request_id TEXT NOT NULL,',
	'	task_id TEXT NOT NULL,',
	'	assigned_agent TEXT NOT NULL,',
	"	action TEXT NOT NULL CHECK (action IN ('pause', 'resume', 'cancel', 'retry')),",
	"	status TEXT NOT NULL CHECK (status IN ('queued', 'applied', 'refused', 'unconfirmed')),",
	'	created_at INTEGER NOT NULL,',
	'	claimed_at INTEGER,',
	'	PRIMARY KEY (owner_id, request_id)',
	');',
	'CREATE INDEX IF NOT EXISTS hub_task_control_pending ON hub_task_control (owner_id, status, claimed_at, created_at);'
].join('\n');

const HUB_HOME_CHAT_DDL = [
	'CREATE TABLE hub_home_chat (',
	'	actor_id TEXT NOT NULL,',
	'	id TEXT NOT NULL,',
	'	payload TEXT NOT NULL,',
	'	created_at INTEGER NOT NULL,',
	'	claimed_at INTEGER,',
	"	status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'refused', 'unconfirmed')),",
	'	PRIMARY KEY (actor_id, id)',
	');'
].join('\n');

export function tasksMigrationSql(): string {
	return [
		'-- Owner-scoped Hub Tasks projection and control outbox.',
		'-- Rollback for a separately approved migration: DROP TABLE IF EXISTS hub_task_control; DROP TABLE IF EXISTS hub_tasks;',
		HUB_TASKS_DDL,
		'',
		HUB_TASK_CONTROL_DDL
	].join('\n');
}

function makeSchema(
	table: string,
	schemaSource: string,
	columns: DataModuleColumn[]
): DataModuleSchema {
	return {
		table,
		columns,
		schemaSource,
		schemaSha256: createHash('sha256').update(schemaSource).digest('hex'),
		verified: true
	};
}

export function hubTasksSchema(): DataModuleSchema {
	return makeSchema('hub_tasks', HUB_TASKS_DDL, [
		{ name: 'owner_id', sqlType: 'TEXT', tsType: 'string', primaryKey: true },
		{ name: 'id', sqlType: 'TEXT', tsType: 'string', primaryKey: true },
		{ name: 'title', sqlType: 'TEXT', tsType: 'string' },
		{ name: 'status', sqlType: 'TEXT', tsType: 'string' },
		{ name: 'project', sqlType: 'TEXT', tsType: 'string', nullable: true },
		{ name: 'assigned_agent', sqlType: 'TEXT', tsType: 'string', nullable: true },
		{ name: 'assigned_at', sqlType: 'INTEGER', tsType: 'number', nullable: true },
		{ name: 'latest_note', sqlType: 'TEXT', tsType: 'string', nullable: true },
		{ name: 'latest_note_at', sqlType: 'INTEGER', tsType: 'number', nullable: true },
		{ name: 'updated_at', sqlType: 'INTEGER', tsType: 'number' },
		{ name: 'synced_at', sqlType: 'INTEGER', tsType: 'number' }
	]);
}

export function hubTaskControlSchema(): DataModuleSchema {
	return makeSchema('hub_task_control', HUB_TASK_CONTROL_DDL, [
		{ name: 'owner_id', sqlType: 'TEXT', tsType: 'string', primaryKey: true },
		{ name: 'request_id', sqlType: 'TEXT', tsType: 'string', primaryKey: true },
		{ name: 'task_id', sqlType: 'TEXT', tsType: 'string' },
		{ name: 'assigned_agent', sqlType: 'TEXT', tsType: 'string' },
		{ name: 'action', sqlType: 'TEXT', tsType: 'string' },
		{ name: 'status', sqlType: 'TEXT', tsType: 'string' },
		{ name: 'created_at', sqlType: 'INTEGER', tsType: 'number' },
		{ name: 'claimed_at', sqlType: 'INTEGER', tsType: 'number', nullable: true }
	]);
}

export function hubHomeChatSchema(): DataModuleSchema {
	return makeSchema('hub_home_chat', HUB_HOME_CHAT_DDL, [
		{ name: 'actor_id', sqlType: 'TEXT', tsType: 'string', primaryKey: true },
		{ name: 'id', sqlType: 'TEXT', tsType: 'string', primaryKey: true },
		{ name: 'payload', sqlType: 'TEXT', tsType: 'string' },
		{ name: 'created_at', sqlType: 'INTEGER', tsType: 'number' },
		{ name: 'claimed_at', sqlType: 'INTEGER', tsType: 'number', nullable: true },
		{ name: 'status', sqlType: 'TEXT', tsType: 'string' }
	]);
}

export const TASKS_SQL = {
	listBase:
		'SELECT id, title, status, project, assigned_agent, assigned_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?',
	listCursor:
		'SELECT id, title, status, project, assigned_agent, assigned_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND (updated_at, id) < (?, ?) ORDER BY updated_at DESC, id DESC LIMIT ?',
	listStatus:
		'SELECT id, title, status, project, assigned_agent, assigned_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND status = ? ORDER BY updated_at DESC, id DESC LIMIT ?',
	listStatusCursor:
		'SELECT id, title, status, project, assigned_agent, assigned_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND status = ? AND (updated_at, id) < (?, ?) ORDER BY updated_at DESC, id DESC LIMIT ?',
	readTask:
		'SELECT id, title, status, project, assigned_agent, assigned_at, latest_note, latest_note_at, updated_at, synced_at FROM hub_tasks WHERE owner_id = ? AND id = ?',
	insertControl:
		'INSERT INTO hub_task_control (owner_id, request_id, task_id, assigned_agent, action, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, request_id) DO NOTHING',
	readControl:
		'SELECT request_id, task_id, action, status, created_at FROM hub_task_control WHERE owner_id = ? AND request_id = ?',
	insertChat:
		'INSERT INTO hub_home_chat (actor_id, id, payload, created_at, status) VALUES (?, ?, ?, ?, ?) ON CONFLICT(actor_id, id) DO NOTHING',
	readChat: 'SELECT id, status, created_at FROM hub_home_chat WHERE actor_id = ? AND id = ?',
	upsertTask:
		'INSERT INTO hub_tasks (owner_id, id, title, status, project, assigned_agent, assigned_at, latest_note, latest_note_at, updated_at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(owner_id, id) DO UPDATE SET title = excluded.title, status = excluded.status, project = excluded.project, assigned_agent = excluded.assigned_agent, assigned_at = excluded.assigned_at, latest_note = excluded.latest_note, latest_note_at = excluded.latest_note_at, updated_at = excluded.updated_at, synced_at = excluded.synced_at',
	pruneTasks: 'DELETE FROM hub_tasks WHERE owner_id = ? AND synced_at < ?'
} as const;

interface SqlSpec {
	name: string;
	kind: 'query' | 'write';
	sql: string;
	params: DataModuleParam[];
	schema: DataModuleSchema;
	ownerColumn: 'owner_id' | 'actor_id';
	callerPath: string;
	callerSymbol: string;
}

type SpecTuple = [string, 'query' | 'write', string, string];
type SpecTarget = Pick<SqlSpec, 'schema' | 'ownerColumn' | 'callerPath' | 'callerSymbol'>;

function buildSpecs(target: SpecTarget, entries: SpecTuple[]): SqlSpec[] {
	return entries.map(([name, kind, sql, params]) => ({
		...target,
		name,
		kind,
		sql,
		params: params.split(',').map((entry) => {
			const [pName, type] = entry.split(':') as [string, DataModuleParam['type']];
			return { name: pName, type };
		})
	}));
}

function tasksDataSpecs(): SqlSpec[] {
	const s = TASKS_SQL;
	const tasks = hubTasksSchema();
	const adapter = {
		callerPath: 'packages/hub/src/routes/api/tasks/tasksDataAdapter.ts',
		callerSymbol: 'taskDataAdapter'
	};
	const projection = {
		callerPath: 'packages/hub/src/routes/api/tasks/handleTasksProjection.ts',
		callerSymbol: 'handleTasksProjection'
	};
	const q = (n: string, sql: string, p: string): SpecTuple => [n, 'query', sql, p];
	const w = (n: string, sql: string, p: string): SpecTuple => [n, 'write', sql, p];
	const upsertParams =
		'ownerId:string,id:string,title:string,status:string,project:unknown,assignedAgent:unknown,assignedAt:unknown,latestNote:unknown,latestNoteAt:unknown,updatedAt:number,syncedAt:number';
	const controlParams =
		'ownerId:string,requestId:string,taskId:string,assignedAgent:string,action:string,status:string,now:number';
	const chatParams = 'ownerId:string,requestId:string,payload:string,now:number,status:string';
	return [
		...buildSpecs({ ...adapter, schema: tasks, ownerColumn: 'owner_id' }, [
			q('listTasks', s.listBase, 'ownerId:string,limit:number'),
			q(
				'listTasks',
				s.listCursor,
				'ownerId:string,cursorUpdatedAt:number,cursorId:string,limit:number'
			),
			q('listTasks', s.listStatus, 'ownerId:string,status:string,limit:number'),
			q(
				'listTasks',
				s.listStatusCursor,
				'ownerId:string,status:string,cursorUpdatedAt:number,cursorId:string,limit:number'
			),
			q('readTask', s.readTask, 'ownerId:string,taskId:string')
		]),
		...buildSpecs({ ...adapter, schema: hubTaskControlSchema(), ownerColumn: 'owner_id' }, [
			w('requestTaskControl', s.insertControl, controlParams),
			q('requestTaskControl', s.readControl, 'ownerId:string,requestId:string')
		]),
		...buildSpecs({ ...adapter, schema: hubHomeChatSchema(), ownerColumn: 'actor_id' }, [
			w('openTaskChat', s.insertChat, chatParams),
			q('openTaskChat', s.readChat, 'ownerId:string,requestId:string')
		]),
		...buildSpecs({ ...projection, schema: tasks, ownerColumn: 'owner_id' }, [
			w('ingestTasksProjection', s.upsertTask, upsertParams),
			w('ingestTasksProjection', s.pruneTasks, 'ownerId:string,syncedAt:number')
		])
	];
}

/** Validate every generated TasksData SQL statement through the data-module contract before writing. */
export function verifyTasksDataSpecs(root: string): number {
	const specs = tasksDataSpecs();
	for (const spec of specs) {
		prepareDataModule(root, {
			target: TASKS_DATA_PATH,
			operation: { kind: spec.kind, name: spec.name, sql: spec.sql, params: spec.params },
			schema: spec.schema,
			ownerScope: { column: spec.ownerColumn, parameter: 'ownerId' },
			caller: { path: spec.callerPath, symbol: spec.callerSymbol, kind: 'route' }
		});
	}
	return specs.length;
}

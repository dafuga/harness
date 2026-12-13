// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { prepareDataModule } from './factoryRunDataModule';
import type { DataModuleParam, DataModuleSchema } from './factoryRunDataModule.types';

export const OPERATION_MIGRATION_PATH = 'packages/hub/db/migrations/0012-hub-operations.sql';

export interface OperationColumnSpec {
	name: string;
	prop: string;
	sqlType: 'TEXT' | 'INTEGER';
	tsType: 'string' | 'number';
	nullable?: boolean;
	primaryKey?: boolean;
	jsonType?: string;
}

export interface OperationSpec {
	factory: 'ReadPlans' | 'ReadRequests' | 'ReadAgents' | 'ReadOpenAsks' | 'ReadScheduled' | 'ReadReminders';
	domain: 'Plans' | 'Vault' | 'Agents' | 'NeedsYou' | 'Scheduled' | 'Reminders';
	step: string;
	apiPath: string;
	table: string;
	dataPath: string;
	dataExport: string;
	clientPath: string;
	clientExport: string;
	outputKey: string;
	itemType: string;
	sortColumn: 'updated_at' | 'created_at' | 'due_at';
	sortDirection: 'DESC' | 'ASC';
	columns: readonly OperationColumnSpec[];
}

function camel(name: string): string {
	return name.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function parseCols(defs: readonly string[], jsonTypes: Record<string, string> = {}): OperationColumnSpec[] {
	const core: OperationColumnSpec[] = [
		{ name: 'owner_id', prop: 'ownerId', sqlType: 'TEXT', tsType: 'string', primaryKey: true },
		{ name: 'id', prop: 'id', sqlType: 'TEXT', tsType: 'string', primaryKey: true }
	];
	const mid = defs.map((def): OperationColumnSpec => {
		const [name, kind] = def.split(':');
		const sqlType = kind.startsWith('I') ? 'INTEGER' : 'TEXT';
		const nullable = kind.endsWith('?');
		const jsonType = jsonTypes[name];
		const prop = jsonType ? name.replace(/_json$/, '') : camel(name);
		return { name, prop, sqlType, tsType: sqlType === 'INTEGER' ? 'number' : 'string', ...(nullable ? { nullable: true } : {}), ...(jsonType ? { jsonType } : {}) };
	});
	const tail: OperationColumnSpec[] = [
		{ name: 'updated_at', prop: 'updatedAt', sqlType: 'INTEGER', tsType: 'number' },
		{ name: 'synced_at', prop: 'syncedAt', sqlType: 'INTEGER', tsType: 'number' }
	];
	return [...core, ...mid, ...tail];
}

export const OPERATION_SPECS: readonly OperationSpec[] = [
	{
		factory: 'ReadPlans', domain: 'Plans', step: 'read-plans', apiPath: 'plans', table: 'hub_plans',
		dataPath: 'packages/hub/src/lib/data/PlansData.ts', dataExport: 'listPlans',
		clientPath: 'packages/hub/src/components/projects-sessions/plansClient.ts', clientExport: 'readPlans',
		outputKey: 'plans', itemType: 'PlanSummary', sortColumn: 'updated_at', sortDirection: 'DESC',
		columns: parseCols(['title:T', 'project:T?', 'state:T', 'stage:T?', 'steps_done:I', 'steps_total:I', 'steps_json:T'], { steps_json: '{ title: string; done: boolean }[]' })
	},
	{
		factory: 'ReadRequests', domain: 'Vault', step: 'read-requests', apiPath: 'vault/requests', table: 'hub_vault_requests',
		dataPath: 'packages/hub/src/lib/data/VaultData.ts', dataExport: 'listRequests',
		clientPath: 'packages/hub/src/components/projects-sessions/vaultRequestsClient.ts', clientExport: 'readRequests',
		outputKey: 'requests', itemType: 'VaultRequestSummary', sortColumn: 'updated_at', sortDirection: 'DESC',
		columns: parseCols(['agent:T', 'task_label:T', 'status:T', 'safe_outcome:T?', 'requested_at:I'])
	},
	{
		factory: 'ReadAgents', domain: 'Agents', step: 'read-agents', apiPath: 'agents', table: 'hub_agents',
		dataPath: 'packages/hub/src/lib/data/AgentsData.ts', dataExport: 'listAgents',
		clientPath: 'packages/hub/src/components/projects-sessions/agentsClient.ts', clientExport: 'readAgents',
		outputKey: 'agents', itemType: 'AgentSummary', sortColumn: 'updated_at', sortDirection: 'DESC',
		columns: parseCols(['name:T', 'state:T', 'machine:T?', 'model:T?', 'current_task:T?', 'session_count:I', 'task_count:I', 'latest_message:T?'])
	},
	{
		factory: 'ReadOpenAsks', domain: 'NeedsYou', step: 'read-open-asks', apiPath: 'needs-you', table: 'hub_needs_you',
		dataPath: 'packages/hub/src/lib/data/NeedsYouData.ts', dataExport: 'listOpenAsks',
		clientPath: 'packages/hub/src/components/projects-sessions/needsYouClient.ts', clientExport: 'readOpenAsks',
		outputKey: 'asks', itemType: 'OpenAskSummary', sortColumn: 'created_at', sortDirection: 'ASC',
		columns: parseCols(['item_id:T', 'agent_id:T', 'title:T', 'question:T', 'options_json:T', 'confirm_kind:T?', 'created_at:I'], { options_json: '{ label: string; effect: string; recommended?: true }[]' })
	},
	{
		factory: 'ReadScheduled', domain: 'Scheduled', step: 'read-scheduled', apiPath: 'scheduled', table: 'hub_scheduled',
		dataPath: 'packages/hub/src/lib/data/ScheduledData.ts', dataExport: 'listScheduled',
		clientPath: 'packages/hub/src/components/projects-sessions/scheduledClient.ts', clientExport: 'readScheduled',
		outputKey: 'runs', itemType: 'ScheduledRunSummary', sortColumn: 'due_at', sortDirection: 'ASC',
		columns: parseCols(['title:T', 'source:T', 'due_state:T', 'due_at:I', 'agent:T?', 'machine:T?', 'recurrence:T?'])
	},
	{
		factory: 'ReadReminders', domain: 'Reminders', step: 'read-reminders', apiPath: 'reminders', table: 'hub_reminders',
		dataPath: 'packages/hub/src/lib/data/RemindersData.ts', dataExport: 'listReminders',
		clientPath: 'packages/hub/src/components/projects-sessions/remindersClient.ts', clientExport: 'readReminders',
		outputKey: 'liveReminders', itemType: 'ReminderSummary', sortColumn: 'due_at', sortDirection: 'ASC',
		columns: parseCols(['item_id:T', 'title:T', 'scope:T', 'armed_at:I', 'due_at:I', 'receipt_state:T?'])
	}
];

export function findOperationSpec(name: string): OperationSpec | undefined {
	return OPERATION_SPECS.find((spec) => spec.factory === name);
}

export function operationTableDdl(spec: OperationSpec): string {
	const cols = spec.columns.map((c) => `\t${c.name} ${c.sqlType}${c.nullable ? '' : ' NOT NULL'},`);
	const dir = spec.sortDirection;
	return [
		`CREATE TABLE IF NOT EXISTS ${spec.table} (`,
		...cols,
		'\tPRIMARY KEY (owner_id, id)',
		');',
		`CREATE INDEX IF NOT EXISTS ${spec.table}_owner_${spec.sortColumn} ON ${spec.table} (owner_id, ${spec.sortColumn} ${dir}, id ${dir});`
	].join('\n');
}

export function operationMigrationSql(): string {
	const drops = OPERATION_SPECS.map((s) => `DROP TABLE IF EXISTS ${s.table};`).join(' ');
	return [
		'-- Owner-scoped Hub read-operation tables with explicit sanitized columns (no raw secrets).',
		`-- Rollback for a separately approved migration: ${drops}`,
		...OPERATION_SPECS.flatMap((spec) => ['', operationTableDdl(spec)])
	].join('\n');
}

export function operationSql(spec: OperationSpec): { base: string; cursor: string } {
	const select = spec.columns.filter((c) => c.name !== 'owner_id').map((c) => c.name).join(', ');
	const dir = spec.sortDirection;
	const op = dir === 'DESC' ? '<' : '>';
	const filter = spec.factory === 'ReadScheduled' ? ' AND source LIKE ?' : '';
	const order = `ORDER BY ${spec.sortColumn} ${dir}, id ${dir} LIMIT ?`;
	return {
		base: `SELECT ${select} FROM ${spec.table} WHERE owner_id = ?${filter} ${order}`,
		cursor: `SELECT ${select} FROM ${spec.table} WHERE owner_id = ?${filter} AND (${spec.sortColumn}, id) ${op} (?, ?) ${order}`
	};
}

function operationSchema(spec: OperationSpec): DataModuleSchema {
	const schemaSource = operationTableDdl(spec);
	return {
		table: spec.table,
		columns: spec.columns.map(({ name, sqlType, tsType, nullable, primaryKey }) => ({
			name, sqlType, tsType, ...(nullable ? { nullable: true } : {}), ...(primaryKey ? { primaryKey: true } : {})
		})),
		schemaSource,
		schemaSha256: createHash('sha256').update(schemaSource).digest('hex'),
		verified: true
	};
}

/** Validate generated operation SQL statements through the data-module contract. */
export function verifyOperationDataSpecs(root: string, targetSpec?: OperationSpec): number {
	const specs = targetSpec ? [targetSpec] : OPERATION_SPECS;
	const baseParams: DataModuleParam[] = [{ name: 'ownerId', type: 'string' }, { name: 'limit', type: 'number' }];
	const cursorParams: DataModuleParam[] = [
		{ name: 'ownerId', type: 'string' }, { name: 'cursorSort', type: 'number' },
		{ name: 'cursorId', type: 'string' }, { name: 'limit', type: 'number' }
	];
	let count = 0;
	for (const spec of specs) {
		const sql = operationSql(spec);
		const schema = operationSchema(spec);
		const caller = { path: `packages/hub/src/routes/api/${spec.apiPath}/handle${spec.factory}.ts`, symbol: `handle${spec.factory}`, kind: 'route' as const };
		for (const [statement, params] of [[sql.base, baseParams], [sql.cursor, cursorParams]] as const) {
			prepareDataModule(root, {
				target: spec.dataPath,
				operation: { kind: 'query', name: spec.dataExport, sql: statement, params: spec.factory === 'ReadScheduled' ? [params[0], {name: 'source', type: 'string'}, ...params.slice(1)] : [...params] },
				schema,
				ownerScope: { column: 'owner_id', parameter: 'ownerId' },
				caller
			});
			count += 1;
		}
	}
	return count;
}

const decisionHelpers = `function confirmation(value: string | null): Pick<OpenAskSummary, 'confirm'> {
	if (value === null) return {};
	if (value === 'money' || value === 'secret' || value === 'deploy') return { confirm: value };
	fail('invalid-decision', 'Unknown confirmation requirement');
}

function decisionOptions(raw: string): OpenAskSummary['options'] {
	let parsed: unknown;
	try { parsed = JSON.parse(raw); } catch { fail('invalid-decision', 'Invalid option data'); }
	if (!Array.isArray(parsed) || parsed.length < 2 || parsed.length > 4)
		fail('invalid-decision', 'Expected two to four choices');
	const options = parsed.map((option) => {
		if (!option || typeof option.label !== 'string' || !option.label.trim() || option.label.length > 2000 ||
			typeof option.effect !== 'string' || (option.recommended !== undefined && typeof option.recommended !== 'boolean'))
			fail('invalid-decision', 'Invalid choice');
		return { label: option.label, effect: option.effect, ...(option.recommended && { recommended: true as const }) };
	});
	if (options.filter((option) => option.recommended).length > 1) fail('invalid-decision', 'Multiple recommendations');
	return options;
}

`;

export function operationDataSource(spec: OperationSpec): string {
	const sql = operationSql(spec);
	const pub = spec.columns.filter((c) => c.name !== 'owner_id');
	const sortProp = pub.find((c) => c.name === spec.sortColumn)?.prop ?? 'updatedAt';
	const hasJson = pub.some((c) => c.jsonType);
	const itemFields = pub.map((c) => c.name === 'confirm_kind' ? "\tconfirm?: 'deploy' | 'money' | 'secret';" : `\t${c.prop}: ${c.jsonType ?? c.tsType}${c.nullable ? ' | null' : ''};`).join('\n');
	const rowFields = pub.map((c) => `\t${c.name}: ${c.tsType}${c.nullable ? ' | null' : ''};`).join('\n');
	const mapped = pub.map((c) => {
		if (c.name === 'confirm_kind') return '\t\t...confirmation(row.confirm_kind),';
		if (c.name === 'options_json') return '\t\toptions: decisionOptions(row.options_json),';
		return c.jsonType ? `\t\t${c.prop}: parseJsonArray<${c.jsonType}>(row.${c.name}),` : `\t\t${c.prop}: row.${c.name},`;
	}).join('\n');
	const arrayHelper = hasJson ? `function parseJsonArray<T>(raw: string): T {\n\tconst parsed: unknown = JSON.parse(raw);\n\treturn (Array.isArray(parsed) ? parsed : []) as T;\n}\n\n` : '';
	const jsonHelper = spec.factory === 'ReadOpenAsks' ? decisionHelpers : arrayHelper;
	const scheduled = spec.factory === 'ReadScheduled';
	const sourceParam = scheduled ? ' source,' : '';
	const check = scheduled ? "const filter = query.source ?? 'all'; if (!['all','tracker','claude'].includes(filter)) fail('invalid-input','Invalid source'); const source = filter === 'all' ? '%' : filter;" : '';
	return `export interface ${spec.itemType} {\n${itemFields}\n}\n\nexport interface ${spec.factory}Query {\n\tcursor?: string;\n\tlimit?: number;${scheduled ? " source?: 'all' | 'tracker' | 'claude';" : ''}\n}\n\nexport interface ${spec.factory}Result {\n\t${spec.outputKey}: ${spec.itemType}[];\n\tnextCursor: string | null;\n}\n\ninterface Row {\n${rowFields}\n}\n\nconst DEFAULT_LIMIT = 25;\nconst MAX_LIMIT = 100;\n\nfunction fail(code: string, message: string): never {\n\tthrow Object.assign(new Error(message), { code });\n}\n\n${jsonHelper}function parseCursor(cursor: string): { sort: number; id: string } {\n\tconst at = cursor.indexOf(':');\n\tif (at <= 0 || at === cursor.length - 1) fail('invalid-input', 'Invalid cursor');\n\tconst sort = Number(cursor.slice(0, at));\n\tconst id = cursor.slice(at + 1);\n\tif (!Number.isSafeInteger(sort) || sort < 0 || !id) fail('invalid-input', 'Invalid cursor');\n\treturn { sort, id };\n}\n\nfunction toSummary(row: Row): ${spec.itemType} {\n\treturn {\n${mapped}\n\t};\n}\n\nexport async function ${spec.dataExport}(\n\tdb: D1Database,\n\townerId: string,\n\tquery: ${spec.factory}Query = {}\n): Promise<${spec.factory}Result> {\n\tconst limit = query.limit ?? DEFAULT_LIMIT;\n\tif (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) fail('invalid-input', 'Invalid limit');\n\t${check}const take = limit + 1;\n\tconst cursor = query.cursor ? parseCursor(query.cursor) : null;\n\tconst result = cursor\n\t\t? await db.prepare(${JSON.stringify(sql.cursor)}).bind(ownerId,${sourceParam} cursor.sort, cursor.id, take).all<Row>()\n\t\t: await db.prepare(${JSON.stringify(sql.base)}).bind(ownerId,${sourceParam} take).all<Row>();\n\tconst rows = result.results;\n\tconst hasMore = rows.length > limit;\n\tconst page = rows.slice(0, limit).map(toSummary);\n\tconst last = page.at(-1);\n\treturn { ${spec.outputKey}: page, nextCursor: hasMore && last ? \`\${last.${sortProp}}:\${last.id}\` : null };\n}`;
}

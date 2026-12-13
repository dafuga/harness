import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { openSqlite } from '../src/adapters/development-tooling/openSqlite';
import {
	OPERATION_SPECS,
	operationDataSource,
	operationMigrationSql,
	verifyOperationDataSpecs,
	type OperationSpec
} from '../src/commands/development-tooling/factory-command/operationDataSource';
import type { SqliteValue } from '../src/core/development-tooling/sqliteTypes';

type D1Like = ReturnType<typeof createSqliteD1>['db'];
type ListFn = (
	db: D1Like,
	ownerId: string,
	query?: { cursor?: string; limit?: number; source?: string }
) => Promise<Record<string, unknown>>;

function createSqliteD1() {
	const sqlite = openSqlite(':memory:');
	sqlite.exec(operationMigrationSql());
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
	return { sqlite, db, close: () => sqlite.close() };
}

function loadGeneratedDataModule(spec: OperationSpec): ListFn {
	const code = operationDataSource(spec);
	expect(code).not.toMatch(/\b(?:db\.exec|node:|process\.env|fetch\s*\()/);
	const { outputText } = ts.transpileModule(code, {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
	});
	const exportsObj: Record<string, unknown> = {};
	new Function('exports', outputText)(exportsObj);
	return exportsObj[spec.dataExport] as ListFn;
}

const choices = [
	{ label: 'Hold', effect: 'Waits' },
	{ label: 'Approve', effect: 'Continues', recommended: true },
	{ label: 'Cancel', effect: 'Stops' }
];

function seedRow(
	sqlite: ReturnType<typeof openSqlite>,
	spec: OperationSpec,
	[ownerId, id, sortVal]: [string, string, number]
): void {
	const cols = spec.columns.map((c) => c.name);
	const placeholders = cols.map(() => '?').join(', ');
	const values: SqliteValue[] = spec.columns.map((c) => {
		if (c.name === 'owner_id') return ownerId;
		if (c.name === 'id') return id;
		if (c.name === spec.sortColumn) return sortVal;
		if (c.name === 'steps_json') return JSON.stringify([{ title: 'Step 1', done: true }]);
		if (c.name === 'confirm_kind') return 'deploy';
		if (c.name === 'options_json')
			return JSON.stringify(choices);
		if (c.sqlType === 'INTEGER') return sortVal;
		return `${ownerId}-${id}-${c.name}`;
	});
	sqlite.prepare(`INSERT INTO ${spec.table} (${cols.join(', ')}) VALUES (${placeholders})`).run(...values);
}

test('verifyOperationDataSpecs validates all 12 operation SQL statements via prepareDataModule', () => {
	const root = mkdtempSync(join(tmpdir(), 'operation-specs-'));
	try {
		expect(verifyOperationDataSpecs(root)).toBe(12);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('all six generated D1 modules isolate owners, paginate stably across ties, and reject bad inputs in SQLite', async () => {
	const d1 = createSqliteD1();
	const t0 = 1_700_000_000_000;
	try {
		for (const spec of OPERATION_SPECS) {
			const listFn = loadGeneratedDataModule(spec);
			seedRow(d1.sqlite, spec, ['owner-a', 'row-1', t0 + 100]);
			seedRow(d1.sqlite, spec, ['owner-a', 'row-2', t0 + 200]);
			seedRow(d1.sqlite, spec, ['owner-a', 'row-3', t0 + 200]);
			seedRow(d1.sqlite, spec, ['owner-b', 'row-b', t0 + 300]);

			const expectedOrder =
				spec.sortDirection === 'DESC' ? ['row-3', 'row-2', 'row-1'] : ['row-1', 'row-2', 'row-3'];

			const p1 = await listFn(d1.db, 'owner-a', { limit: 1 });
			const items1 = p1[spec.outputKey] as { id: string; steps?: unknown[]; options?: unknown[] }[];
			expect(items1.map((r) => r.id), spec.factory).toEqual([expectedOrder[0]]);
			expect(typeof p1.nextCursor).toBe('string');
			if (spec.factory === 'ReadPlans') expect(items1[0].steps).toEqual([{ title: 'Step 1', done: true }]);
			if (spec.factory === 'ReadOpenAsks')
				expect(items1[0].options).toEqual(choices);

			const p2 = await listFn(d1.db, 'owner-a', { limit: 1, cursor: p1.nextCursor as string });
			const items2 = p2[spec.outputKey] as { id: string }[];
			expect(items2.map((r) => r.id), spec.factory).toEqual([expectedOrder[1]]);
			expect(typeof p2.nextCursor).toBe('string');

			const p3 = await listFn(d1.db, 'owner-a', { limit: 1, cursor: p2.nextCursor as string });
			const items3 = p3[spec.outputKey] as { id: string }[];
			expect(items3.map((r) => r.id), spec.factory).toEqual([expectedOrder[2]]);
			expect(p3.nextCursor).toBeNull();

			const ownerB = await listFn(d1.db, 'owner-b', { limit: 10 });
			expect((ownerB[spec.outputKey] as { id: string }[]).map((r) => r.id)).toEqual(['row-b']);
			expect(ownerB.nextCursor).toBeNull();

			await expect(listFn(d1.db, 'owner-a', { limit: 0 })).rejects.toMatchObject({
				code: 'invalid-input'
			});
			await expect(listFn(d1.db, 'owner-a', { limit: 101 })).rejects.toMatchObject({
				code: 'invalid-input'
			});
			await expect(listFn(d1.db, 'owner-a', { cursor: 'bad-cursor' })).rejects.toMatchObject({
				code: 'invalid-input'
			});
		}
	} finally {
		d1.close();
	}
});

test('Needs-you preserves option order and confirmation requirements and rejects corrupt decisions', async () => {
	const d1 = createSqliteD1();
	const spec = OPERATION_SPECS.find((entry) => entry.factory === 'ReadOpenAsks')!;
	const list = loadGeneratedDataModule(spec);
	const read = async () => ((await list(d1.db, 'owner')).asks as unknown[])[0];
	try {
		seedRow(d1.sqlite, spec, ['owner', 'ask', 100]);
		const update = d1.sqlite.prepare('UPDATE hub_needs_you SET confirm_kind = ?, options_json = ?');
		for (const confirm of ['deploy', 'money', 'secret']) {
			update.run(confirm, JSON.stringify(choices));
			expect(await read()).toMatchObject({ confirm, options: choices });
		}
		update.run(null, JSON.stringify(choices));
		expect(await read()).not.toHaveProperty('confirm');
		update.run('unexpected', JSON.stringify(choices));
		await expect(read()).rejects.toMatchObject({ code: 'invalid-decision' });
		for (const options of [[choices[0]], [...choices, ...choices], [choices[1], choices[1]], [null, choices[1]], [{ label: ' ' }, choices[1]]]) {
			update.run('deploy', JSON.stringify(options));
			await expect(read()).rejects.toMatchObject({ code: 'invalid-decision' });
		}
	} finally {
		d1.close();
	}
});

test('Scheduled filters by source before pagination without broadening owner scope', async () => {
	const d1 = createSqliteD1();
	const spec = OPERATION_SPECS.find(s=>s.factory==='ReadScheduled')!;
	try {
		for(const id of ['a','b','c','d']) seedRow(d1.sqlite,spec,[id==='d'?'other':'owner',id,100]);
		d1.sqlite.exec("UPDATE hub_scheduled SET source = CASE WHEN id = 'a' THEN 'Claude' ELSE 'Tracker' END");
		const list = loadGeneratedDataModule(spec);
		const query = (source:string,cursor?:string)=>list(d1.db,'owner',{source,limit:1,cursor});
		const first = await query('tracker');
		expect(first.runs).toMatchObject([{id:'b'}]);
		expect((await query('tracker',first.nextCursor as string)).runs).toMatchObject([{id:'c'}]);
		expect((await query('claude')).nextCursor).toBeNull();
		expect((await query('all')).runs).toMatchObject([{id:'a'}]);
		await expect(query('bogus')).rejects.toMatchObject({code:'invalid-input'});
	} finally { d1.close(); }
});

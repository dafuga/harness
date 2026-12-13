import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import {
	createDataModuleHooks,
	DATA_MODULE_ACTIONS,
	DATA_MODULE_HANDLERS,
	mockDataModuleGuard,
	prepareDataModule,
	validateParameterizedSql,
	writeDataModule
} from '../src/commands/development-tooling/factory-command/factoryRunDataModule';
import { withTempRepo } from './support/temporary';
import {
	EXTENDED_HANDLERS,
	isOutsideActionWired
} from '../src/commands/development-tooling/factory-command/factoryRunAdapterRegistry';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';

test('data-module prepare, check and write are registered live factory actions', async () => {
	for (const action of ['data-module:prepare', 'data-module:check', 'data-module:write']) {
		expect(isOutsideActionWired(action)).toBe(true);
		expect(EXTENDED_HANDLERS[action]).toBeTypeOf('function');
	}
	await withTempRepo(async (repo) => {
		const adapter = hostOutsideAdapter(repo.root, join(repo.root, 'run'));
		const prepared = await adapter('data-module', 'prepare', queryReq);
		const checked = await adapter('data-module', 'check', {
			prepared,
			output: { path: queryReq.target, content: validQueryCode }
		});
		expect(checked).toMatchObject({ ok: true, operation: 'listPosts' });
		const written = await adapter('data-module', 'write', { prepared, content: validQueryCode });
		expect(written).toMatchObject({ ok: true, target: queryReq.target });
	});
});

const schemaSource =
	'CREATE TABLE posts (id INTEGER PRIMARY KEY, owner_id TEXT NOT NULL, title TEXT NOT NULL, published INTEGER NOT NULL);';
const schemaSha256 = createHash('sha256').update(schemaSource).digest('hex');

const baseSchema = {
	table: 'posts',
	columns: [
		{ name: 'id', sqlType: 'INTEGER', tsType: 'number' as const, primaryKey: true },
		{ name: 'owner_id', sqlType: 'TEXT', tsType: 'string' as const },
		{ name: 'title', sqlType: 'TEXT', tsType: 'string' as const },
		{ name: 'published', sqlType: 'INTEGER', tsType: 'number' as const }
	],
	schemaSha256,
	schemaSource,
	verified: true as const
};

const baseCaller = {
	path: 'packages/hub/src/routes/posts/+page.server.ts',
	symbol: 'load',
	kind: 'route' as const
};

const queryReq = {
	target: 'packages/hub/src/lib/data/listPosts.ts',
	operation: {
		kind: 'query' as const,
		name: 'listPosts',
		sql: 'SELECT id, title, published FROM posts WHERE published = ? AND owner_id = ? ORDER BY id DESC',
		params: [
			{ name: 'published', type: 'number' as const },
			{ name: 'ownerId', type: 'string' as const }
		],
		returnType: 'Promise<PostRow[]>'
	},
	schema: baseSchema,
	ownerScope: { column: 'owner_id', parameter: 'ownerId' },
	caller: baseCaller
};

const writeReq = {
	target: 'packages/hub/src/lib/data/updatePostTitle.ts',
	operation: {
		kind: 'write' as const,
		name: 'updatePostTitle',
		sql: 'UPDATE posts SET title = ? WHERE id = ? AND owner_id = ?',
		params: [
			{ name: 'title', type: 'string' as const },
			{ name: 'id', type: 'number' as const },
			{ name: 'ownerId', type: 'string' as const }
		]
	},
	schema: baseSchema,
	ownerScope: { column: 'owner_id', parameter: 'ownerId' },
	caller: { ...baseCaller, symbol: 'actions.update' }
};

const validQueryCode = `export interface PostRow { id: number; title: string; published: number; }
export async function listPosts(db: D1Database, published: number, ownerId: string): Promise<PostRow[]> {
	const res = await db.prepare('SELECT id, title, published FROM posts WHERE published = ? AND owner_id = ? ORDER BY id DESC').bind(published, ownerId).all<PostRow>();
	return res.results;
}`;

const validWriteCode = `export async function updatePostTitle(db: D1Database, title: string, id: number, ownerId: string): Promise<void> {
	await db.prepare('UPDATE posts SET title = ? WHERE id = ? AND owner_id = ?').bind(title, id, ownerId).run();
}`;

test('prepareDataModule validates typed query and write requests with verified schema and caller', () =>
	withTempRepo((repo) => {
		const q = prepareDataModule(repo.root, queryReq);
		expect(q.ok).toBe(true);
		expect(q.target).toBe(queryReq.target);
		expect(q.prompt).toContain('listPosts (query)');
		expect(q.prompt).toContain(`posts, sha256:${schemaSha256}`);
		expect(q.prompt).toContain('load (route) in packages/hub/src/routes/posts/+page.server.ts');

		const w = prepareDataModule(repo.root, writeReq);
		expect(w.ok).toBe(true);
		expect(w.operation.kind).toBe('write');
	}));

test('prepareDataModule rejects unverified schemas, bad callers, path traversal, and symlinks', () =>
	withTempRepo((repo) => {
		expect(() =>
			prepareDataModule(repo.root, { ...queryReq, schema: { ...baseSchema, verified: false } })
		).toThrow(/INVALID_DATA_MODULE_REQUEST/);
		expect(() =>
			prepareDataModule(repo.root, {
				...queryReq,
				schema: { ...baseSchema, schemaSha256: 'a'.repeat(64) }
			})
		).toThrow(/INVALID_DATA_MODULE_REQUEST/);
		expect(() =>
			prepareDataModule(repo.root, { ...queryReq, schema: { ...baseSchema, table: 'other_table' } })
		).toThrow(/INVALID_DATA_MODULE_REQUEST/);
		expect(() =>
			prepareDataModule(repo.root, {
				...queryReq,
				caller: { ...baseCaller, path: queryReq.target }
			})
		).toThrow(/INVALID_DATA_MODULE_REQUEST/);
		expect(() => prepareDataModule(repo.root, { ...queryReq, target: '../outside.ts' })).toThrow(
			/INVALID_DATA_MODULE_REQUEST/
		);

		mkdirSync(join(repo.root, 'packages/hub/src/lib/data'), { recursive: true });
		writeFileSync(join(repo.root, 'real.ts'), '');
		symlinkSync(join(repo.root, 'real.ts'), join(repo.root, queryReq.target));
		expect(() => prepareDataModule(repo.root, queryReq)).toThrow(/E_PATH_OUTSIDE/);
	}));

test('validateParameterizedSql enforces operation kind, table scope, WHERE on mutations, and bind counts', () => {
	expect(
		validateParameterizedSql(
			'SELECT id FROM posts WHERE id = ?',
			{ kind: 'query', params: [{ name: 'id', type: 'number' }] },
			baseSchema
		)
	).toBe(1);
	const unsafeCases: Array<
		[
			string,
			Parameters<typeof validateParameterizedSql>[1],
			Parameters<typeof validateParameterizedSql>[3]?
		]
	> = [
		['SELECT id FROM posts WHERE id = ${id}', { kind: 'query' }],
		['SELECT id FROM posts; DROP TABLE posts', { kind: 'query' }],
		['DELETE FROM posts WHERE id = ?', { kind: 'query' }],
		['SELECT id FROM posts', { kind: 'write' }],
		['UPDATE posts SET title = ?', { kind: 'write' }],
		['DELETE FROM posts', { kind: 'write' }],
		['SELECT id FROM users WHERE id = ?', { kind: 'query' }],
		['SELECT id FROM posts WHERE id = ?', { kind: 'query', params: [] }],
		['SELECT id FROM posts WHERE id = ?', { kind: 'query' }, { bindCount: 2 }]
	];
	for (const [sql, op, options] of unsafeCases) {
		expect(() => validateParameterizedSql(sql, op, baseSchema, options)).toThrow(/E_UNSAFE_SQL/);
	}
});

test('mockDataModuleGuard and writeDataModule enforce mock isolation and safe scoped writes', async () => {
	await expect(mockDataModuleGuard('write')).rejects.toMatchObject({ code: 'E_HOST_CALL_IN_MOCK' });
	await withTempRepo((repo) => {
		const prepared = prepareDataModule(repo.root, writeReq);
		const outDir = join(repo.root, 'out', 'run-1');
		expect(() =>
			writeDataModule(repo.root, outDir, { prepared, content: validWriteCode, mock: true })
		).toThrow(/E_HOST_CALL_IN_MOCK/);

		const written = writeDataModule(repo.root, outDir, { prepared, content: validWriteCode });
		expect(written.ok).toBe(true);
		expect(written.path).toBe(join(outDir, 'files', writeReq.target));
		expect(readFileSync(written.path, 'utf8')).toBe(validWriteCode);
		expect(existsSync(join(repo.root, writeReq.target))).toBe(false);

		const hooks = createDataModuleHooks();
		expect(Object.keys(DATA_MODULE_ACTIONS)).toEqual([
			'data-module:prepare',
			'data-module:check',
			'data-module:write'
		]);
		expect(Object.keys(DATA_MODULE_HANDLERS)).toEqual([
			'data-module:prepare',
			'data-module:check',
			'data-module:write'
		]);
		expect(hooks.checkOutput(prepared, { path: writeReq.target, content: validWriteCode }).ok).toBe(
			true
		);
		expect(dirname(written.path)).toBe(join(outDir, 'files', 'packages/hub/src/lib/data'));
	});
});

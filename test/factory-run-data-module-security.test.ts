import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import {
	assertDataModuleOutput,
	buildDataModulePrompt,
	dataModuleStepPrompt,
	prepareDataModule,
	validateParameterizedSql
} from '../src/commands/development-tooling/factory-command/factoryRunDataModule';
import { withTempRepo } from './support/temporary';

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

const badQueryPayloads = [
	{ path: 'packages/hub/src/lib/data/wrong.ts', content: validQueryCode },
	{
		path: queryReq.target,
		content: `import { PersistenceAdapter } from '../models/types';\n${validQueryCode}`
	},
	{
		path: queryReq.target,
		content: `import { readFileSync } from 'node:fs';\n${validQueryCode}`
	},
	{
		path: queryReq.target,
		content: `export async function listPosts(db: D1Database, p: number) { return db.prepare(\`SELECT * FROM posts WHERE published = \${p}\`).all(); }`
	},
	{
		path: queryReq.target,
		content: `export async function listPosts(db: D1Database) { return db.exec('SELECT * FROM posts'); }`
	},
	{
		path: queryReq.target,
		content: `export async function listPosts(db: D1Database) { return db.prepare('SELECT * FROM posts WHERE published = ?').all(); }`
	},
	{
		path: queryReq.target,
		content: `export async function listPosts(db: D1Database, a: number, b: number) { return db.prepare('SELECT * FROM posts WHERE published = ?').bind(a, b).all(); }`
	},
	{
		path: queryReq.target,
		content: `export async function otherName(db: D1Database, p: number) { return db.prepare('SELECT * FROM posts WHERE published = ?').bind(p).all(); }`
	}
];

test('assertDataModuleOutput accepts direct-to-D1 modules and rejects model layers, unsafe SQL, and host calls', () =>
	withTempRepo((repo) => {
		const preparedQ = prepareDataModule(repo.root, queryReq);
		const preparedW = prepareDataModule(repo.root, writeReq);

		const resQ = assertDataModuleOutput(
			preparedQ,
			JSON.stringify({ files: [{ path: queryReq.target, content: validQueryCode }] })
		);
		expect(resQ.ok).toBe(true);
		expect(resQ.statements).toEqual([
			'SELECT id, title, published FROM posts WHERE published = ? AND owner_id = ? ORDER BY id DESC'
		]);

		const resW = assertDataModuleOutput(preparedW, {
			path: writeReq.target,
			content: validWriteCode
		});
		expect(resW.ok).toBe(true);
		expect(resW.kind).toBe('write');

		for (const payload of badQueryPayloads) {
			expect(() => assertDataModuleOutput(preparedQ, payload)).toThrow();
		}
	}));

test('owner scoped D1 modules bind the verified owner in every statement', () => {
	const prepared = prepareDataModule(process.cwd(), queryReq);
	expect(prepared.prompt).toContain('owner_id must use only ownerId');
	const unsafe = validQueryCode.replace('AND owner_id = ?', '').replace(', ownerId)', ')');
	expect(() =>
		assertDataModuleOutput(prepared, { path: queryReq.target, content: unsafe })
	).toThrow(/owner_id = \?/i);
	const swapped = validQueryCode.replace('.bind(published, ownerId)', '.bind(ownerId, published)');
	expect(() =>
		assertDataModuleOutput(prepared, { path: queryReq.target, content: swapped })
	).toThrow(/ownerId parameter/);
	expect(() =>
		prepareDataModule(process.cwd(), {
			...queryReq,
			operation: {
				...queryReq.operation,
				sql: 'SELECT id FROM posts WHERE published = ? AND id = ?'
			}
		})
	).toThrow(/owner_id = \?/i);
	expect(() => prepareDataModule(process.cwd(), { ...queryReq, ownerScope: undefined })).toThrow(
		/INVALID_DATA_MODULE_REQUEST/
	);
	const ownerScope = { column: 'owner_id', parameter: 'ownerId' };
	const ownerParams = [
		{ name: 'ownerId', type: 'string' as const },
		{ name: 'title', type: 'string' as const }
	];
	expect(
		validateParameterizedSql(
			'INSERT INTO posts (owner_id, title) VALUES (?, ?)',
			{ kind: 'write', params: ownerParams },
			baseSchema,
			{ bindCount: 2, ownerScope }
		)
	).toBe(2);
	expect(() =>
		validateParameterizedSql(
			'SELECT id FROM posts WHERE id = ? OR owner_id = ?',
			{ kind: 'query', params: ownerParams },
			baseSchema,
			{ ownerScope }
		)
	).toThrow(/cannot use OR/i);
	expect(() =>
		validateParameterizedSql(
			'INSERT INTO posts (owner_id, title) VALUES (?, ?)',
			{ kind: 'write', params: [...ownerParams].reverse() },
			baseSchema,
			{ ownerScope }
		)
	).toThrow(/ownerId parameter/);
});

test('dataModuleStepPrompt enriches prompt only from validated prepared facts', () =>
	withTempRepo((repo) => {
		const prepared = prepareDataModule(repo.root, queryReq);
		const prompt = buildDataModulePrompt(prepared);
		expect(prompt).toContain('No string interpolation, no intermediate model/ORM/adapter layer');
		expect(
			dataModuleStepPrompt('DataFactory', 'code', 'fallback', { 'prepared-data-module': prepared })
		).toBe(prompt);
		expect(
			dataModuleStepPrompt('DataFactory', 'code', 'fallback', {
				'prepared-data-module': { bad: true }
			})
		).toBe('fallback');
	}));

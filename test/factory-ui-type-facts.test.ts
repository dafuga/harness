import { symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import { pin, commit, row, write, source, tile, scope, entries } from './support/uiTypeFacts';
import { readUiTargetApis as read } from '../src/commands/development-tooling/factory-command/factoryRunUiTargetApis';

const fields = [
	{ name: 'id', type: 'string', optional: false },
	{ name: 'label', type: 'string', optional: false },
	{ name: 'amount', type: 'number', optional: false },
	{ name: 'highlighted', type: 'boolean', optional: true }
];
const imports = [
	{ name: 'Snippet', from: 'svelte' },
	{ name: 'Area', from: '$reports/lib/area.types' },
	{ name: 'Tile', from: './entry.types', imported: 'Entry' }
];
const shapes = [
	{ name: 'Area', values: ['north', 'south', 'both'] },
	{ name: 'Tile', fields }
];

test('pin direct named props to type-only import specifiers, exact field shapes and union domains', () =>
	withTempRepo((repo) => {
		const sha = pin(repo);
		write(repo.root, tile, entries.replace('amount:number', 'guessed:string'));
		write(repo.root, scope, "export type Area='wrong'|'guessed'");
		commit(repo);
		write(repo.root, tile, 'uncommitted source');
		const [facts] = read(repo.root, sha, [row]);
		expect(facts).toEqual({
			path: row.path,
			componentName: 'Panel',
			blob: repo.git('rev-parse', sha + ':' + row.path),
			props: [
				{ name: 'area', type: 'Area', optional: false },
				{ name: 'entries', type: 'Tile[]', optional: false },
				{ name: 'extra', type: 'Snippet', optional: true }
			],
			typeImports: imports,
			typeShapes: shapes
		});
		expect(JSON.stringify(facts)).not.toMatch(
			/DO_NOT_SEND|NEVER EXECUTE|NotUsed|Secret|runtime|guessed|private/
		);
	}));

test('only type-only imports count and static local object aliases need no import', () =>
	withTempRepo((repo) => {
		const local = source
			.replace(
				"import type {Entry as Tile, NotUsed} from './entry.types';",
				'type Tile = {id:string; label:string; amount:number; highlighted?:boolean};'
			)
			.replace('type Area', 'Area');
		const [facts] = read(repo.root, pin(repo, local), [row]);
		expect(facts).toMatchObject({ typeImports: [imports[0]], typeShapes: [shapes[1]] });
		expect(JSON.stringify(facts)).not.toContain('area.types');
	}));

test('only referenced types are eligible, never package code, runtime files, unrelated modules or fixture values', () =>
	withTempRepo((repo) => {
		const component = source
			.replace("from './entry.types'", "from 'vendor'")
			.replace("from '$reports/lib/area.types'", "from './runtime'");
		write(repo.root, tile.replace('entry.types', 'runtime'), "export type Area='DO_NOT_SEND';");
		const [facts] = read(repo.root, pin(repo, component), [row]);
		expect(facts).toMatchObject({ typeImports: [imports[0]] });
		expect(facts).not.toHaveProperty('typeShapes');
		expect(JSON.stringify(facts)).not.toMatch(/vendor|runtime|DO_NOT_SEND/);
	}));

test('supports explicit declaration files, relative paths inside src and original specifiers', () =>
	withTempRepo((repo) => {
		const component = source
			.replace('$reports/lib/area.types', '../../lib/area.types.ts')
			.replace('./entry.types', './model.d.ts');
		write(repo.root, tile.replace('entry.types.ts', 'model.d.ts'), entries);
		const [facts] = read(repo.root, pin(repo, component), [row]);
		expect(facts).toMatchObject({
			typeImports: [
				imports[0],
				{ name: 'Area', from: '../../lib/area.types.ts' },
				{ name: 'Tile', from: './model.d.ts', imported: 'Entry' }
			],
			typeShapes: shapes
		});
	}));

test('refuses symlinks and attempts to resolve outside the bounded declaration roots', () =>
	withTempRepo((repo) => {
		pin(repo);
		unlinkSync(join(repo.root, tile));
		symlinkSync(join(repo.root, scope), join(repo.root, tile));
		const sha = commit(repo);
		expect(() => read(repo.root, sha, [row])).toThrow();
		for (const specifier of [
			'../../../hidden.types',
			'$reports/../hidden.types',
			'/tmp/unsafe.types',
			'./bad\\path.types'
		]) {
			const ref = commit(
				repo,
				source.replace('./entry.types', () => specifier)
			);
			expect(() => read(repo.root, ref, [row])).toThrow();
		}
	}));

test('refuses unsafe declarations, merging, malformed syntax and unbounded metadata', () =>
	withTempRepo((repo) => {
		pin(repo);
		for (const value of [
			'export interface Entry {id:string; id:number}',
			'export interface Entry {id:string} export interface Entry {id:string}',
			'export interface Entry {__proto__: string}',
			'export interface Entry {id: string;',
			'export interface Entry {' +
				Array.from({ length: 65 }, (_, i) => 'n' + i + ':number').join(';') +
				'}'
		]) {
			write(repo.root, tile, value);
			const sha = commit(repo);
			expect(() => read(repo.root, sha, [row])).toThrow();
		}
	}));

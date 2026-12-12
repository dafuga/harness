import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import { row, path, pin, commit, write, tile } from './support/uiTypeFacts';
import { code as newCode, project, props } from './support/uiNewTarget';
import {
	assertUiTargetApis,
	checkUiTargetApis
} from '../src/commands/development-tooling/factory-command/factoryRunUiTargetApis';
import {
	readUiVisualFixture,
	uiVisualFixtureProps
} from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';

const fields = 'title:string; dueLabel:string; sourceLabel:string';
const inline = '{' + fields + '}[]';
const script = (type: string, decl = '', binding = 'rows = []') =>
	'<script lang="ts">' +
	decl +
	'\nlet { ' +
	binding +
	' }: { rows: ' +
	type +
	' } = $props();</script>';
const local = (members: string) => script('CardRow[]', 'type CardRow = {' + members + '};');
const bundle = (content: string) => JSON.stringify({ files: [{ path, content }] });
const mismatch = { stage: 'api', path, prop: 'rows', reason: 'prop type mismatch' };
const terminal = expect.objectContaining({ code: 'INVALID_BUILD_REQUEST' });

test('accepts a pinned inline row and an identical local record without executing candidate code', () =>
	withTempRepo((repo) => {
		const sha = pin(repo, script(inline));
		const candidate = local(fields).replace(
			'type CardRow',
			'throw Error("NEVER EXECUTE"); type CardRow'
		);
		expect(() => assertUiTargetApis(repo.root, sha, [row], bundle(candidate))).not.toThrow();
		expect(checkUiTargetApis(repo.root, sha, [row], bundle(candidate))).toBeUndefined();
	}));

test('expands both sides including nested arrays, chained aliases, interfaces and whitespace', () =>
	withTempRepo((repo) => {
		const sha = pin(
			repo,
			script(
				'Group[]',
				'type Text=string; type Group = { name: Text; children?: Item[] }; interface Item { a:number; b?:Text }'
			)
		);
		const other = script(
			'Items',
			'type Items = Alias[]; type Alias = {children?: { b?: string, a: number }[]; name:string};'
		);
		expect(checkUiTargetApis(repo.root, sha, [row], bundle(other))).toBeUndefined();
		for (const bad of ['b: string', 'b?: number', 'b?: string; extra?:string']) {
			expect(
				checkUiTargetApis(repo.root, sha, [row], bundle(other.replace('b?: string', bad)))
			).toEqual(mismatch);
		}
	}));

test('compares expanded fields exactly and reports only pinned keys', () =>
	withTempRepo((repo) => {
		const sha = pin(repo, local(fields));
		for (const bad of [
			fields + '; extra?:string',
			fields + '; extra:string',
			fields.replace('title:string;', ''),
			fields.replace('title', 'title?'),
			fields.replace('title:string', 'title:number'),
			fields.replace('title', 'privateName')
		]) {
			expect(checkUiTargetApis(repo.root, sha, [row], bundle(local(bad)))).toEqual(mismatch);
		}
		const check = (content: string) => checkUiTargetApis(repo.root, sha, [row], bundle(content));
		expect(check('<p>No props</p>')).toEqual({ ...mismatch, reason: 'missing prop' });
		expect(check(script(inline).replace('rows:', 'rows?:'))).toEqual({
			...mismatch,
			reason: 'prop optionality mismatch'
		});
		for (const optional of [true, false]) {
			const source = script(
				inline + '; privateKey' + (optional ? '?' : '') + ':string',
				'',
				'rows=[],privateKey=""'
			);
			expect(check(source)).toEqual({
				stage: 'api',
				path,
				reason: optional ? 'unexpected optional prop' : 'unexpected required prop'
			});
		}
	}));

test('malformed, cyclic, ambiguous, unverified and unsafe declarations never earn feedback', () =>
	withTempRepo((repo) => {
		const sha = pin(repo, script(inline));
		const check = (content: string) => checkUiTargetApis(repo.root, sha, [row], bundle(content));
		for (const decl of [
			'type R=R;',
			'type R={child:S};type S=R;',
			'type R<T>=T;',
			'type R=any;',
			'type R=unknown;',
			'type R={a:string;a:number};',
			'type R={a:string};type R={a:string};',
			'interface R {a:string} interface R {a:string}',
			'import type {R} from "./hidden.types";',
			'import type {R} from "./hidden.types";type R={a:string};',
			'type R={a:string}; const R=1;',
			'interface R extends Unknown {a:string}',
			''
		])
			expect(() => check(script('R[]', decl))).toThrow(terminal);
		for (const binding of ['rows', 'rows = load()', 'rows = null', 'rows = [run()]', 'rows = 12']) {
			expect(() => check(script('Items', 'type Items = {x:string}[];', binding))).toThrow(terminal);
		}
		for (const source of [
			'<script>',
			script(inline) + script(inline),
			script(inline).replace('let {', 'let {oops,')
		])
			expect(() => check(source)).toThrow(terminal);
		for (const code of [undefined, 'bad', JSON.stringify({ files: [] }), bundle('')])
			expect(() => checkUiTargetApis(repo.root, sha, [row], code)).toThrow(terminal);
		expect(() => checkUiTargetApis(repo.root, 'HEAD', [row], bundle('<p/>'))).toThrow(terminal);
		expect(() =>
			checkUiTargetApis(repo.root, sha, [{ ...row, path: '../bad' }], bundle('<p/>'))
		).toThrow(terminal);
		const badPin = commit(repo, script('R[]', 'type R = R;'));
		expect(() => checkUiTargetApis(repo.root, badPin, [row], bundle('<p/>'))).toThrow(terminal);
	}));

test('accepts only the original checked import, never same-spelling substitutions', () =>
	withTempRepo((repo) => {
		const spec = 'import type {Entry as Tile} from "./entry.types";';
		const sha = pin(repo, script('Tile[]', spec));
		const check = (decl: string) =>
			checkUiTargetApis(repo.root, sha, [row], bundle(script('Tile[]', decl)));
		expect(check(spec)).toBeUndefined();
		for (const bad of [
			spec.replace('Entry', 'Other'),
			spec.replace('entry', 'other'),
			spec.replace('type ', ''),
			spec + 'type Tile={a:string};',
			'type Tile={a:string};',
			''
		])
			expect(() => check(bad)).toThrow(terminal);
		const missing = commit(repo, script('Tile[]', spec.replace('entry', 'other')));
		expect(() => checkUiTargetApis(repo.root, missing, [row], bundle('<p/>'))).toThrow(terminal);
	}));

test('applies exact local alias compatibility to signed new target fixtures without relaxing default or import rules', () =>
	withTempRepo((repo) => {
		const { binding, pin, request } = project(repo);
		const visualFixture = readUiVisualFixture(repo.root, binding, pin());
		const content = script(
			'Entry[]',
			'type Entry={state:string;title:string;author:string};'
		).replaceAll('rows', 'entries');
		const verify = (source: string) =>
			uiVisualFixtureProps({ ...request, visualFixture, 'ui-part-code': newCode(source) });
		expect(verify(content)).toEqual(props);
		for (const bad of [
			content.replace('state:', 'extra?:string;state:'),
			content.replace('= []', '= load()'),
			content.replace('type Entry', 'import type {X} from "./secret";type Entry')
		])
			expect(() => verify(bad)).toThrow();
	}));

test('a later terminal failure outranks an earlier proven mismatch across the entire wave', () =>
	withTempRepo((repo) => {
		const second = path.replace('Panel.svelte', 'Other.svelte');
		write(repo.root, second, script(inline));
		const sha = pin(repo, script(inline));
		const prepared = [
			row,
			{ ...row, componentName: 'Other', part: 'other', path: second, target: second }
		];
		const wave = (content: string) =>
			JSON.stringify({
				files: [
					{ path, content: '<p>omitted</p>' },
					{ path: second, content }
				]
			});
		expect(() =>
			checkUiTargetApis(repo.root, sha, prepared, wave(script(inline, '', 'rows=load()')))
		).toThrow(terminal);
		expect(checkUiTargetApis(repo.root, sha, prepared, wave(local(fields)))).toEqual({
			...mismatch,
			reason: 'missing prop'
		});
	}));

test('malformed second rune and cycles inside an imported declaration stay terminal', () =>
	withTempRepo((repo) => {
		const sha = pin(repo, script(inline));
		const two = script(inline).replace(
			'</script>',
			'let { other }: { other:string } = $props();</script>'
		);
		expect(() => checkUiTargetApis(repo.root, sha, [row], bundle(two))).toThrow(terminal);
		const typed = script('Entry[]', 'import type {Entry} from "./entry.types";');
		write(repo.root, tile, 'export interface Entry { loop?: Entry[] }');
		const cyclic = commit(repo, typed);
		expect(() => checkUiTargetApis(repo.root, cyclic, [row], bundle(typed))).toThrow(terminal);
	}));

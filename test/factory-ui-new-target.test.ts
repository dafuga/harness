import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compile } from 'svelte/compiler';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import { setupFixture } from './support/uiFixtureLoader';
import {
	code,
	contract,
	path,
	production,
	project,
	props,
	target,
	type
} from './support/uiNewTarget';
import {
	readUiVisualFixture,
	uiVisualFixtureProps,
	uiNewTargetContracts
} from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';

test('approved new target supplies only signed values to its tester, only shapes to code-part', () =>
	withTempRepo((repo) => {
		const { binding, pin, request, row } = project(repo);
		writeFileSync(join(repo.root, path), '<p>Local decoy</p>');
		const visualFixture = readUiVisualFixture(repo.root, binding, pin());
		const req = {
			...request,
			visualFixture,
			props: { entries: ['spoof'] },
			contract: [],
			fixtureProps: {},
			'new target contracts': []
		};
		const actual = uiVisualFixtureProps(req);
		expect(actual).toEqual(props);
		expect(Object.isFrozen(actual?.entries)).toBe(true);
		const facts = uiNewTargetContracts(visualFixture, [row]);
		expect(facts).toEqual([{ path, componentName: 'Inbox', props: contract }]);
		expect(Object.isFrozen(facts[0].props)).toBe(true);
		expect(JSON.stringify(facts)).not.toMatch(/private|pending|fixture|Sha256|blob/i);
		expect(uiNewTargetContracts(undefined, [row])).toEqual([]);
		expect(uiVisualFixtureProps({ ...req, visualFixture: undefined })).toBeUndefined();
		expect(req['ui-part-code']).toBe(code());
		expect(compile(production, { generate: 'client' }).js.code).not.toMatch(
			/private author|private title|visual-fixture|build-approvals/
		);
		expect(repo.git('ls-tree', 'HEAD', '--', path)).toBe('');
	}));

test('rejects forged fixtures and projections for stale or unrelated rows', () =>
	withTempRepo((repo) => {
		const { binding, pin, request, row } = project(repo);
		const fixture = readUiVisualFixture(repo.root, binding, pin());
		for (const patch of [
			{ part: 'other' },
			{ path: 'src/Other.svelte' },
			{ componentName: 'Other' },
			{ planSha256: 'c'.repeat(64) }
		]) {
			expect(() => uiNewTargetContracts(fixture, [{ ...row, ...patch }])).toThrow();
		}
		expect(() => uiNewTargetContracts({ ...fixture }, [row])).toThrow();
		expect(() => uiVisualFixtureProps({ ...request, visualFixture: { ...fixture } })).toThrow();
	}));

test('rejects unknown, duplicate, malformed and untyped targets, keys, values and contracts', () =>
	withTempRepo((repo) => {
		const { binding, pin } = project(repo);
		function invalid(targets: unknown) {
			expect(() => readUiVisualFixture(repo.root, binding, pin(targets))).toThrow();
		}
		invalid([target, target]);
		for (const patch of [
			{ path: 'src/Other.svelte' },
			{ path: '../Inbox.svelte' },
			{ contract: undefined },
			{ contract: [] },
			{ contract: [...contract, ...contract] },
			{ source: 'inline' },
			{ props: {} },
			{ props: { ...props, action: 'navigate' } }
		])
			invalid([{ ...target, ...patch }]);
		for (const entries of [
			null,
			'x',
			[{}],
			[{ ...props.entries[0], state: 4 }],
			[{ ...props.entries[0], extra: true }],
			[{ ...props.entries[0], title: '<script>' }]
		]) {
			invalid([{ ...target, props: { entries } }]);
		}
		for (const patch of [
			{ optional: true },
			{ optional: undefined },
			{ default: [] },
			{ name: 'other' },
			{ name: 'constructor' },
			{ name: 'onclick' },
			{ type: 'Entry[]' },
			{ type: 'Snippet' },
			{ type: 'unknown' },
			{ type: 'string | number' },
			{ type: '() => void' },
			{ type: '{ action: string }[]' },
			{ type: '{ x: string; x: string }[]' },
			{ type: 'string; export type Leak = string' }
		]) {
			invalid([{ ...target, contract: [{ ...contract[0], ...patch }], props: { entries: [] } }]);
		}
	}));

test.each(['<p>Static</p>', production])(
	'existing targets cannot use the new contract path %#',
	(existing) =>
		withTempRepo((repo) => {
			const { binding, pin } = project(repo, existing);
			expect(() => readUiVisualFixture(repo.root, binding, pin())).toThrow();
		})
);

test('all generated fields and empty defaults must match before mounting', () =>
	withTempRepo((repo) => {
		const { binding, pin, request } = project(repo);
		const visualFixture = readUiVisualFixture(repo.root, binding, pin());
		const bad = [
			'<p>missing</p>',
			production.replace(': { entries: ' + type + ' }', ''),
			production.replace('entries:', 'entries?:'),
			production.replace('title: string', 'label: string'),
			production.replace('state: string', 'state: number'),
			production.replace('state: string', 'state?: string'),
			production.replace('state: string', 'state: string; extra: number'),
			production.replace('= []', ''),
			production.replace('= []', '= load()'),
			production.replace('= []', '= [{title:"example"}]'),
			production.replace('entries: ', 'hidden: string; entries: ')
		];
		for (const value of [
			undefined,
			'bad',
			JSON.stringify({ files: [] }),
			JSON.stringify({
				files: [
					{ path, content: production },
					{ path, content: production }
				]
			}),
			...bad.map(code)
		]) {
			expect(() =>
				uiVisualFixtureProps({ ...request, visualFixture, 'ui-part-code': value })
			).toThrow();
		}
	}));

test('rejects production imports including renamed, dynamic, escaped and module-script forms', () =>
	withTempRepo((repo) => {
		const { binding, pin, request } = project(repo);
		const visualFixture = readUiVisualFixture(repo.root, binding, pin());
		for (const token of [
			'import data from "./visual-fixture.json";',
			'import x from "./factoryUiFixtureProps";',
			'import("./visual-"+"fixture.json");',
			'import x from "./visual-\\x66ixture.json";',
			'const x=require("../build-approvals/a");'
		]) {
			const content = production.replace('let {', token + 'let {');
			expect(() =>
				uiVisualFixtureProps({ ...request, visualFixture, 'ui-part-code': code(content) })
			).toThrow();
		}
		const content = '<script module>import x from "./visual-fixture.json";</script>' + production;
		expect(() =>
			uiVisualFixtureProps({ ...request, visualFixture, 'ui-part-code': code(content) })
		).toThrow();
	}));

test('existing mixed plans keep typed coverage while new contracts are checked across the wave', () =>
	withTempRepo((repo) => {
		const { binding, document, pin, request } = setupFixture(repo);
		binding.approvedPlan.sections.push({ id: 'summary', path, componentName: 'Inbox' });
		const read = (targets: unknown) =>
			readUiVisualFixture(repo.root, binding, pin({ ...document, targets }));
		const visualFixture = read([...document.targets, target]);
		const rows = [
			...request['prepared-targets'],
			{ ...request['prepared-targets'][0], part: 'summary', path, target: path }
		];
		const run = (content: string) =>
			uiVisualFixtureProps({
				...request,
				visualFixture,
				'prepared-targets': rows,
				'ui-part-code': JSON.stringify({
					files: [
						{ path: request.target, content: '<p>existing</p>' },
						{ path, content }
					]
				})
			});
		expect(run(production)).toEqual(document.targets[0].props);
		expect(() => run('<p>Missing API</p>')).toThrow();
		expect(() => read([target])).toThrow();
	}));

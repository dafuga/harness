import { linkSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from 'vitest';
import { withTempRepo } from './support/temporary';
import { setupFixture, frame, path, props, sha } from './support/uiFixtureLoader';
import {
	readUiVisualFixture,
	uiVisualFixtureProps
} from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';

test('only the tester receives immutable props from committed target APIs, never production', () =>
	withTempRepo((repo) => {
		const { root, git } = repo;
		const { pin, binding, request, file } = setupFixture(repo);
		const digest = pin();
		writeFileSync(join(root, path), '<div>untrusted local edits</div>');
		const visualFixture = readUiVisualFixture(root, binding, digest);
		unlinkSync(file);
		const content = '<p data-part="overview">{scope}</p>';
		const code = JSON.stringify({ files: [{ path, content }] });
		const req = { ...request, visualFixture, 'ui-part-code': code };
		expect(uiVisualFixtureProps(req)).toEqual(props);
		expect(Object.isFrozen(visualFixture.targets[0].props)).toBe(true);
		expect(Object.isFrozen(visualFixture.targets[0].props.entries)).toBe(true);
		expect(Object.isFrozen(visualFixture.targets)).toBe(true);
		expect(visualFixture.visualFixtureSha256).toBe(digest);
		expect(req['ui-part-code']).toBe(code);
		expect(git('diff', '--name-only')).toBe(path);
		expect(git('show', 'HEAD:' + path)).not.toMatch(/Fixture only|visual-fixture/);
		expect(uiVisualFixtureProps(request)).toBeUndefined();
		for (const patch of [
			{ item: 'other' },
			{ buildName: 'other' },
			{ planCommit: 'other' },
			{ planSha256: 'other' },
			{ target: frame.path },
			{ part: 'Frame' },
			{ 'prepared-targets': [] },
			{ visualFixture: { ...visualFixture } },
			{ visualFixture: null }
		]) {
			expect(() => uiVisualFixtureProps({ ...req, ...patch })).toThrow();
		}
		for (const specifier of [
			'../output/build-approvals/demo.json',
			'./visual-fixture.json',
			'./factoryRunUiVisualFixture'
		]) {
			const source = '<script>import fixture from "' + specifier + '"</script>';
			expect(() =>
				uiVisualFixtureProps({
					...req,
					'ui-part-code': JSON.stringify({ files: [{ path, content: source }] })
				})
			).toThrow();
		}
	}));
test('rejects wrong scope, digest, paths, duplicates and extra fields', () =>
	withTempRepo((repo) => {
		const { binding, document, pin } = setupFixture(repo);
		const read = (value: unknown) => readUiVisualFixture(repo.root, binding, pin(value));
		const { targets } = document;
		for (const patch of [
			{ item: 'other' },
			{ name: 'other' },
			{ planCommit: 'a'.repeat(40) },
			{ planSha256: sha('other') },
			{ designBindingSha256: sha('other') },
			{ extra: true },
			{ targets: [] },
			{ targets: [frame] },
			{ targets: [...targets, frame] },
			{ targets: [frame, frame] },
			{ targets: [frame, { path: '../Panel.svelte', props }] },
			{ targets: [frame, { path, props, code: 'x' }] }
		]) {
			expect(() => read({ ...document, ...patch })).toThrow();
		}
		const digest = pin();
		expect(() => readUiVisualFixture(repo.root, binding, sha('wrong'))).toThrow();
		expect(() =>
			readUiVisualFixture(repo.root, { ...binding, designBindingSha256: '' }, digest)
		).toThrow();
		expect(() =>
			readUiVisualFixture(repo.root, { ...binding, item: '../sample' }, digest)
		).toThrow();
		expect(() => read(' '.repeat(65537) + JSON.stringify(document))).toThrow();
		expect(() => read('{"')).toThrow();
	}));
test('rejects unsafe and ill-typed values, unknown keys and malformed snippet records', () =>
	withTempRepo((repo) => {
		const { document, binding, pin } = setupFixture(repo);
		function read(panel: unknown, other: unknown = frame.props) {
			const targets = [
				{ path, props: panel },
				{ path: frame.path, props: other }
			];
			return readUiVisualFixture(repo.root, binding, pin({ ...document, targets }));
		}
		for (const slot of [
			null,
			'raw',
			{ snippetText: '' },
			{ snippetText: 32 },
			{ snippetText: 'x', html: true },
			{ snippetText: '</script>' },
			{ snippetText: '()=>evil()' }
		])
			expect(() => read({ ...props, slot })).toThrow();
		for (const entries of [
			null,
			'not array',
			[{ snippetText: 'x' }],
			[{ constructor: 'x' }],
			[JSON.parse('{"__proto__":{}}')],
			['x'.repeat(5000)],
			Array(300).fill(1),
			[[[[[[[[[[[1]]]]]]]]]]]
		])
			expect(() => read({ ...props, entries })).toThrow();
		for (const rows of [
			[{ label: 'x' }],
			[{ label: 'x', count: '1' }],
			[{ label: 'x', count: 1, extra: true }]
		])
			expect(() => read(props, { ...frame.props, rows })).toThrow();
		expect(() => read({ ...props, unknown: 1 })).toThrow();
		expect(() => read({ entries: [] })).toThrow();
		expect(() => read({ scope: 'idle', entries: [] })).not.toThrow();
	}));
test('required Snippet cannot be supplied by JSON', async () => {
	await withTempRepo((repo) => {
		const { binding, pin, document } = setupFixture(repo, 'children:Snippet');
		writeFileSync(
			join(repo.root, path),
			'<script lang="ts">let {scope,entries,children}:{scope:Scope;entries:Entry[];children:Snippet}=$props();</script>'
		);
		repo.git('add', path);
		repo.git('commit', '-qm', 'layout child');
		binding.planCommit = document.planCommit = repo.git('rev-parse', 'HEAD');
		const { scope, entries } = props;
		const read = (data: unknown) =>
			readUiVisualFixture(
				repo.root,
				binding,
				pin({ ...document, targets: [{ path, props: data }, frame] })
			);
		expect(() => read({ scope, entries, children: props.slot })).toThrow();
		expect(() => read({ scope, entries })).not.toThrow();
	});
	return withTempRepo((repo) => {
		const { binding, pin } = setupFixture(repo, 'slot:Snippet');
		expect(() => readUiVisualFixture(repo.root, binding, pin())).toThrow();
	});
});
test('refuses missing, linked, aliased or substituted files and directories', () =>
	withTempRepo((repo) => {
		const { binding, pin, file, dir } = setupFixture(repo);
		const digest = pin(),
			read = () => readUiVisualFixture(repo.root, binding, digest);
		const other = join(repo.root, 'outside');
		renameSync(file, other);
		expect(read).toThrow();
		symlinkSync(other, file);
		expect(read).toThrow();
		unlinkSync(file);
		linkSync(other, file);
		expect(read).toThrow();
		unlinkSync(file);
		renameSync(other, file);
		renameSync(dir, other);
		symlinkSync(other, dir);
		expect(read).toThrow();
	}));

test('declared prop-free and new components accept only empty tester inputs alongside typed targets', () =>
	withTempRepo((repo) => {
		const { root, git } = repo;
		const { binding, document, pin } = setupFixture(repo);
		const empty = 'src/Empty.svelte',
			fresh = 'src/New.svelte';
		writeFileSync(join(root, empty), '<p>Static</p>');
		git('add', empty);
		git('commit', '-qm', 'static component');
		binding.planCommit = document.planCommit = git('rev-parse', 'HEAD');
		for (const [part, target] of [
			['Empty', empty],
			['New', fresh]
		]) {
			binding.approvedPlan.sections.push({ id: part, path: target, componentName: part });
			const row = { part, path: target, target, planSha256: binding.planSha256 };
			const visualFixture = readUiVisualFixture(root, binding, pin());
			const req = { ...binding, ...row, visualFixture, 'prepared-targets': [row] };
			expect(uiVisualFixtureProps(req)).toEqual({});
			expect(Object.isFrozen(uiVisualFixtureProps(req))).toBe(true);
			const extra = { path: target, props: { label: 'unexpected' } };
			expect(() =>
				readUiVisualFixture(
					root,
					binding,
					pin({ ...document, targets: [...document.targets, extra] })
				)
			).toThrow();
			expect(() =>
				readUiVisualFixture(root, binding, pin({ ...document, targets: [frame] }))
			).toThrow();
		}
	}));
test('rejects duplicate JSON keys, including escaped duplicates', () =>
	withTempRepo((repo) => {
		const { binding, document, pin } = setupFixture(repo);
		const json = JSON.stringify(document).replace('"item":', '"\\u0069tem":"duplicate","item":');
		expect(() => readUiVisualFixture(repo.root, binding, pin(json))).toThrow();
	}));

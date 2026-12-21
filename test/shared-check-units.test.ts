import { poolTemporaryDirectory } from '../scripts/shared-checks/checkUnitBuild';
import { expect, test } from 'vitest';
import { dependencies, graph } from '../scripts/shared-checks/checkUnitGraph';
import { allPassed } from '../scripts/shared-checks/checkUnitHistory';
import { contextLimit } from '../scripts/shared-checks/checkUnitCapacity';
import {
	hasBuiltFactoryReplay,
	verifyContract,
	screenshots,
	unitJobs,
	verifyContract
} from '../scripts/shared-checks/checkUnitJobs';
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

test('a new registered component inherits the full viewport matrix without a new test', () => {
	const jobs = screenshots({
		id: 'component-Example',
		name: 'Example',
		kind: 'component',
		pages: [],
		paths: []
	});
	expect(new Set(jobs.map((j) => j.id)).size).toBe(8);
	expect(jobs.map((j) => j.viewport)).toContain('phone');
});
test('nested page selection includes module, factory, child, parent, and terminates on cycles', () => {
	const links = new Map([
		['page', ['parent']],
		['parent', ['child']],
		['child', ['factory', 'parent']],
		['factory', ['module']],
		['unrelated', []]
	]);
	expect(dependencies(links, ['page'])).toEqual(['child', 'factory', 'module', 'page', 'parent']);
});
test('resolve imports, aliases and re-exports from the same dependency graph', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-selection-'));
	try {
		const files = ['one', 'two', 'three'].map((key) => key + '.ts');
		writeFileSync(join(dir, files[0]), "export {x} from './two';");
		writeFileSync(join(dir, files[1]), "import {x} from './three';");
		writeFileSync(join(dir, files[2]), 'export const x=true;');
		expect(dependencies(graph(dir, files), [files[0]])).toEqual([...files].sort());
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
test('missing, duplicate or failed results cannot advance the branch', () => {
	const a = { id: 'a', elapsedMs: 1 },
		b = { id: 'b', elapsedMs: 2 };
	const jobs = [a, b].map((r) => ({ ...r, files: [] }));
	expect(allPassed(jobs, [a])).toBe(false);
	expect(allPassed(jobs, [a, a])).toBe(false);
	expect(allPassed(jobs, [a, { ...b, error: 'failed' }])).toBe(false);
	expect(allPassed(jobs, [b, a])).toBe(true);
});
test('RAM headroom and CPU govern extra contexts', () => {
	const gb = 1024 ** 3;
	expect(contextLimit(gb, 32 * gb, 8)).toBe(1);
	expect(contextLimit(12 * gb, 32 * gb, 8)).toBe(7);
});

test('module contract and sibling changes reach factory, parent components and pages', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-ownership-'));
	try {
		const files = {
			'specification/units/demo.module.child.json': JSON.stringify({
				kind: 'module',
				id: 'child',
				owns: { source: ['src/a.ts', 'src/b.ts'] }
			}),
			'specification/units/demo.module.wrapper.json': JSON.stringify({
				kind: 'module',
				id: 'wrapper',
				owns: { source: ['src/use.ts'] },
				dependencies: [{ unit: 'child' }]
			}),
			'src/a.ts': 'export const a = 1;',
			'src/b.ts': 'export const b = 1;',
			'src/use.ts': 'export const use = 1;',
			'packages/hub/src/lib/factories/DemoFactory.ts':
				"export {use} from '../../../../../src/use';",
			'designs/factories/DemoFactory/factory.json': '{}',
			'packages/hub/src/Leaf.svelte': "import {use} from '$lib/factories/DemoFactory';",
			'packages/hub/src/Parent.svelte': "import Leaf from './Leaf.svelte';",
			'packages/hub/src/Page.svelte': "import Parent from './Parent.svelte';",
			'src/other.ts': ''
		};
		for (const [file, source] of Object.entries(files)) {
			mkdirSync(dirname(join(dir, file)), { recursive: true });
			writeFileSync(join(dir, file), source);
		}
		const links = graph(dir, Object.keys(files));
		expect(dependencies(links, ['packages/hub/src/Page.svelte'])).toEqual(
			Object.keys(files)
				.filter((file) => file !== 'src/other.ts')
				.sort()
		);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('factory replay jobs include matching and partial builds, skipping unbuilt or replaced plans', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-factory-replay-'));
	const write = (rel: string, body: string) => {
		const target = join(dir, rel);
		mkdirSync(join(target, '..'), { recursive: true });
		writeFileSync(target, body);
	};
	try {
		expect(hasBuiltFactoryReplay(dir, 'MissingFactory')).toBe(false);
		write('output/build-plans/factories/PlanOnlyFactory/plan.json', '{"parts":[{"stepId":"a"}]}');
		expect(hasBuiltFactoryReplay(dir, 'PlanOnlyFactory')).toBe(false);
		write(
			'output/build-plans/factories/StaleFactory/plan.json',
			'{"parts":[{"stepId":"new-step"}]}'
		);
		write('output/built-factories/StaleFactory/steps/old-step/old-step.ts', 'export {};');
		expect(hasBuiltFactoryReplay(dir, 'StaleFactory')).toBe(false);
		write(
			'output/build-plans/factories/PartialFactory/plan.json',
			'{"parts":[{"stepId":"kept"},{"stepId":"deleted"}]}'
		);
		write('output/built-factories/PartialFactory/steps/kept/kept.ts', 'export {};');
		expect(hasBuiltFactoryReplay(dir, 'PartialFactory')).toBe(true);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
test('verifyContract accepts declaration-only modules and honors declaredContract semantics', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-verify-contract-'));
	const write = (rel: string, body: string) => {
		const target = join(dir, rel);
		mkdirSync(join(target, '..'), { recursive: true });
		writeFileSync(target, body);
	};
	try {
		write('types.d.ts', '/// <reference path="./ambient.d.ts" />\n');
		write(
			'dts.json',
			JSON.stringify({
				id: 'm.dts',
				owns: { source: ['types.d.ts'] },
				contract: { origin: 'declared', inputs: [], outputs: [], errors: [] }
			})
		);
		expect(() => verifyContract(dir, 'dts.json')).not.toThrow();

		write('empty.ts', '// nothing exported\n');
		write(
			'empty.json',
			JSON.stringify({
				id: 'm.empty',
				owns: { source: ['empty.ts'] },
				contract: { origin: 'declared', inputs: [], outputs: [], errors: [] }
			})
		);
		expect(() => verifyContract(dir, 'empty.json')).toThrow('m.empty');

		write('decl.ts', 'export function run(x = helper()) { return x; }\n');
		write(
			'decl.json',
			JSON.stringify({
				id: 'm.decl',
				owns: { source: ['decl.ts'] },
				contract: {
					origin: 'declared',
					inputs: [{ name: 'run.x', type: 'Custom', required: false }],
					outputs: [{ name: 'result', type: 'Authored result' }],
					errors: []
				}
			})
		);
		expect(() => verifyContract(dir, 'decl.json')).not.toThrow();

		write('decl.ts', 'export function run(x = helper(), extra: string) { return x + extra; }\n');
		expect(() => verifyContract(dir, 'decl.json')).toThrow('m.decl');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
test('all Hub factories have a generated job even without a matching build plan', () => {
	const jobs = unitJobs(process.cwd());
	const names = jobs.flatMap((j) => (j.factory ? [j.factory] : []));
	expect(names.length).toBeGreaterThanOrEqual(54);
	expect(names).toEqual(
		expect.arrayContaining(['TasksFactory', 'BackupServerFactory', 'MergesServerFactory'])
	);
	expect(jobs.find((j) => j.factory === 'BackupServerFactory')?.files).toContain(
		'packages/tracker-hub/src/lib/projects-sessions/backup/backupVerify.ts'
	);
});

test('empty module contracts require real re-exports or type references', () => {
	const dir = mkdtempSync(join(tmpdir(), 'harness-forwarding-'));
	try {
		writeFileSync(
			join(dir, 'unit.json'),
			JSON.stringify({
				id: 'wrapper',
				owns: { source: ['wrapper.ts'], symbols: [] },
				contract: { inputs: [], outputs: [] }
			})
		);
		const verify = () => verifyContract(dir, 'unit.json');
		writeFileSync(join(dir, 'wrapper.ts'), "export * from './core';");
		expect(verify).toThrow();
		writeFileSync(join(dir, 'core.ts'), 'export const ok=true;');
		expect(verify).not.toThrow();
		writeFileSync(join(dir, 'wrapper.ts'), '// empty');
		expect(verify).toThrow();
		writeFileSync(join(dir, 'wrapper.ts'), 'export function extra():number{return 0;}');
		expect(verify).toThrow();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('workers keep healthy temp storage and fall back locally when inodes run out', () => {
	const root = mkdtempSync(join(tmpdir(), 'harness-worker-temp-'));
	try {
		const sibling = join(root, 'sibling');
		writeFileSync(sibling, 'safe');
		expect(poolTemporaryDirectory(root, { files: 100, ffree: 90 })).toBeUndefined();
		expect(poolTemporaryDirectory(root, { files: 0, ffree: 0 })).toBeUndefined();
		const target = poolTemporaryDirectory(root, { files: 100, ffree: 0 });
		expect(poolTemporaryDirectory(root, { files: 1048576, ffree: 52 })).toBe(target);
		expect(target).toBe(join(root, 'packages/hub/.cache/unit-temp'));
		writeFileSync(join(target!, 'test'), 'local');
		expect(readFileSync(sibling, 'utf8')).toBe('safe');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

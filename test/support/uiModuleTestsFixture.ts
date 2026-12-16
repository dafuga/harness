import { createHash } from 'node:crypto';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runFactory } from '../../src/commands/development-tooling/factory-command/factoryRunRunner';
import type * as UiAdapters from '../../src/commands/development-tooling/factory-command/factoryRunUiModuleTests';
import type { FactoryRunOptions } from '../../src/commands/development-tooling/factory-command/factoryRun.types';
import { createTempDirectory } from './temporary';

export const header = 'packages/reports/src/Panel.svelte';
export const footer = 'src/Footer.svelte';
export const planSha256 = 'a'.repeat(64);
export const prepared = ['Header', 'Title', 'Footer'].map((part, i) => ({
	part,
	target: i === 2 ? footer : header,
	path: i === 2 ? footer : header,
	planSha256,
	componentName: i === 2 ? 'Footer' : 'Panel',
	content: 'Design instructions',
	sharedDependencies: []
}));
export const files = [
	{
		path: header,
		content: '<section data-part="Header"><h2 data-part="Title">Welcome</h2></section>'
	},
	{ path: footer, content: '<footer data-part="Footer">Copyright</footer>' }
];
export const code = ' ' + JSON.stringify({ files }) + '\n';
export const codeSha256 = createHash('sha256').update(code).digest('hex');
export const inputs = {
	'ui-part-code': code,
	'prepared-targets': prepared,
	'judge-rows': prepared.map((row) => ({ ...row, status: 'pending-review' })),
	'landed-parts': {
		target: header,
		paths: [header, footer],
		branch: 'build/demo',
		commit: 'b'.repeat(40),
		parts: prepared.map((row) => row.part)
	}
};

const roots: string[] = [];

export function cleanupUiModuleWorkspaces() {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
}

export async function workspace(child = true) {
	const root = await createTempDirectory('ui-module-');
	roots.push(root);
	for (const name of child ? ['UIBuildFactory', 'TestFactory'] : ['UIBuildFactory']) {
		for (const layer of ['designs/factories', 'output/built-factories']) {
			const folder = join(layer, name);
			cpSync(folder, join(root, folder), { recursive: true });
		}
	}
	const path = join(root, 'designs/factories/UIBuildFactory/factory.json');
	const spec = JSON.parse(readFileSync(path, 'utf8'));
	spec.flows = [{ name: 'tests', steps: ['run-module-unit-tests', 'run-test-factory'] }];
	writeFileSync(path, JSON.stringify(spec));
	return root;
}

export async function adapters() {
	const path = '../../src/commands/development-tooling/factory-command/factoryRunUiModuleTests.ts';
	return import(path) as Promise<typeof UiAdapters>;
}

export async function build(root: string, overrides: Partial<FactoryRunOptions> = {}) {
	const { runUiModuleTests, runUiTestFactory } = await adapters();
	const outDir = join(root, 'out');
	const outputs: Record<string, unknown> = {};
	const trace: string[] = [];
	const receipt = await runFactory('UIBuildFactory', {
		root,
		outDir,
		inputs,
		env: {},
		onStepOutput(id, result) {
			trace.push(id);
			Object.assign(outputs, result);
		},
		outsideAdapter: async (family, action, request) => {
			const enriched = { ...request, ...inputs, ...outputs, planSha256 };
			if (family === 'module-tests' && action === 'invoke')
				return runUiModuleTests(root, enriched, outDir);
			if (family === 'test-factory' && action === 'invoke')
				return runUiTestFactory(root, enriched, outDir);
			throw Error('unexpected host action ' + family);
		},
		modelCaller: async ({ prompt, model }) => {
			expect(prompt).toContain('childChecks');
			expect(prompt).not.toContain('run-receipt.json');
			trace.push('review');
			return { model, costUsd: 0, data: { 'test-factory-result': { ok: true, passed: true } } };
		},
		...overrides
	});
	return { receipt, outputs, trace };
}

export async function moduleOnly(root: string, bag: Record<string, unknown>) {
	const path = join(root, 'designs/factories/UIBuildFactory/factory.json');
	const spec = JSON.parse(readFileSync(path, 'utf8'));
	spec.flows = [{ name: 'module-only', steps: ['run-module-unit-tests'] }];
	writeFileSync(path, JSON.stringify(spec));
	const outputs: Record<string, unknown> = {};
	const receipt = await runFactory('UIBuildFactory', {
		root,
		outDir: join(root, 'out-live'),
		inputs: bag,
		env: {},
		onStepOutput(_id, result) {
			Object.assign(outputs, result);
		}
	});
	return { receipt, outputs };
}

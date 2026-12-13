import { createHash } from 'node:crypto';
import { cpSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { runModuleUnitTestFactory } from '../src/commands/development-tooling/factory-command/moduleUnitTestFactory';
import type * as UiAdapters from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests';
import { createTempDirectory } from './support/temporary';

const header = 'packages/reports/src/Panel.svelte';
const footer = 'src/Footer.svelte';
const planSha256 = 'a'.repeat(64);
const prepared = ['Header', 'Title', 'Footer'].map((part, i) => ({
	part,
	target: i === 2 ? footer : header,
	path: i === 2 ? footer : header,
	planSha256,
	componentName: i === 2 ? 'Footer' : 'Panel',
	content: 'Design instructions',
	sharedDependencies: []
}));
const files = [
	{
		path: header,
		content: '<section data-part="Header"><h2 data-part="Title">Welcome</h2></section>'
	},
	{ path: footer, content: '<footer data-part="Footer">Copyright</footer>' }
];
const code = ' ' + JSON.stringify({ files }) + '\n';
const codeSha256 = createHash('sha256').update(code).digest('hex');
const inputs = {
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
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

async function workspace(child = true) {
	const root = await createTempDirectory('ui-module-live-');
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

async function adapters() {
	const path = '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests.ts';
	return import(path) as Promise<typeof UiAdapters>;
}

async function moduleOnly(root: string, bag: Record<string, unknown>) {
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

test('the automatic TestFactory call cannot turn a missing design into a module pass', async () => {
	const root = await workspace(false);
	const options = { root, mock: true, env: {}, inputs, outDir: 'out' };
	const receipt = await runFactory('UIBuildFactory', options);
	expect(receipt.status, 'missing TestFactory design must stop the parent').toBe('failed');
	expect(receipt.stoppedAt).toBe('run-test-factory');
	expect(receipt.steps.find((s) => s.stepId === receipt.stoppedAt)?.errorCode).toBe(
		'E_SUB_FACTORY_FAILED'
	);
});

test('ModuleUnitTestFactory compiles each prepared file and matches literal markers to rows', async () => {
	const run = (source: string) =>
		runModuleUnitTestFactory(
			{ factory: 'ModuleUnitTestFactory', inputs: { ...inputs, 'ui-part-code': source } },
			['mock']
		);
	const malformed = [
		'not JSON',
		JSON.stringify({ files: files.slice(1) }),
		JSON.stringify({ files: [...files, files[0]] }),
		JSON.stringify({ files: [...files, { path: 'src/Extra.svelte', content: '<div/>' }] }),
		code.replace('Panel.svelte', '../Panel.svelte'),
		code.replace('Header', 'Footer'),
		code.replace('Title', 'Header'),
		code.replace('</section>', ''),
		...[
			'<!-- <footer data-part="Footer"/> -->',
			'<footer data-part={name}/>',
			'<footer data-part="footer"/>'
		].map((content) => JSON.stringify({ files: [files[0], { path: footer, content }] }))
	];
	for (const source of malformed)
		await expect(run(source)).rejects.toMatchObject({ code: 'MODULE_UNIT_TESTS_FAILED' });
	await expect(run(code)).resolves.toMatchObject({ status: 'passed', passed: true, codeSha256 });
});

test('UI actions refuse commands, altered inputs, symlinks, and caller-supplied passes', async () => {
	const { runUiModuleTests, runUiTestFactory } = await adapters();
	const root = await workspace();
	const outDir = join(root, 'out');
	const moduleRequest = { ...inputs, part: code, planSha256 };
	for (const extra of [
		{ command: 'false' },
		{ testPath: '../bad' },
		{ part: code.trim() },
		{ planSha256: 'c'.repeat(64) },
		{ 'prepared-targets': prepared.slice(1) },
		{ 'judge-rows': [] }
	]) {
		await expect(runUiModuleTests(root, { ...moduleRequest, ...extra }, outDir)).rejects.toThrow();
	}
	symlinkSync(tmpdir(), join(root, 'src'));
	await expect(runUiModuleTests(root, moduleRequest, outDir)).rejects.toThrow();
	const passed = { status: 'passed', ok: true, passed: true };
	const receipts = { mock: passed, live: passed };
	const query = {
		...inputs,
		target: header,
		modes: ['mock', 'live'],
		budgetUsd: 0.5,
		receipts,
		...passed
	};
	await expect(runUiTestFactory(root, query, outDir)).rejects.toThrow();
});

test('live run-module-unit-tests uses the default host adapter with the actual bundle', async () => {
	const { receipt, outputs } = await moduleOnly(await workspace(), inputs);
	expect(receipt.status).toBe('passed');
	expect(receipt.steps.find((s) => s.stepId === 'run-module-unit-tests')?.status).toBe('passed');
	expect(outputs['module-test-result']).toMatchObject({
		ok: true,
		passed: true,
		codeSha256,
		planSha256,
		paths: [header, footer],
		parts: prepared.map((row) => row.part)
	});
});

test('live run-module-unit-tests fails closed on a malformed bundle', async () => {
	const { receipt } = await moduleOnly(await workspace(), {
		...inputs,
		'ui-part-code': 'not JSON'
	});
	expect(receipt.status).toBe('failed');
	expect(receipt.stoppedAt).toBe('run-module-unit-tests');
	expect(receipt.steps.find((s) => s.stepId === 'run-module-unit-tests')?.errorCode).toBe(
		'MODULE_UNIT_TESTS_FAILED'
	);
});

test('default host refuses module-tests:invoke without runner proof', async () => {
	const root = await workspace();
	const host = hostOutsideAdapter(root, join(root, 'out'));
	await expect(host('module-tests', 'invoke', { part: code })).rejects.toMatchObject({
		code: 'E_ACTION_NOT_WIRED'
	});
	await expect(host('module-tests', 'invoke', {})).rejects.toMatchObject({
		code: 'E_ACTION_NOT_WIRED'
	});
});

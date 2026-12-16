import { readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { runModuleUnitTestFactory } from '../src/commands/development-tooling/factory-command/moduleUnitTestFactory';
import {
	adapters,
	build,
	cleanupUiModuleWorkspaces,
	code,
	codeSha256,
	files,
	footer,
	header,
	inputs,
	moduleOnly,
	planSha256,
	prepared,
	workspace
} from './support/uiModuleTestsFixture';

afterEach(cleanupUiModuleWorkspaces);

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

test('the generated steps consume both real child gates once and retain each receipt', async () => {
	const root = await workspace();
	const { receipt, outputs, trace } = await build(root);
	expect(receipt.steps.filter((s) => s.status === 'failed')).toEqual([]);
	expect(receipt.status).toBe('passed');
	expect(trace).toEqual(['run-module-unit-tests', 'review', 'run-test-factory']);
	expect(outputs['module-test-result']).toMatchObject({ ok: true, passed: true, codeSha256 });
	const result = outputs['test-factory-result'] as Record<string, unknown>;
	expect(result).toMatchObject({ ok: true, passed: true, codeSha256 });
	for (const mode of ['mock', 'live']) {
		const path = join(root, 'out/sub-factories/TestFactory', mode, 'run-receipt.json');
		const child = JSON.parse(readFileSync(path, 'utf8'));
		expect(child).toMatchObject({
			name: 'TestFactory',
			mode,
			status: 'passed',
			paidCalls: 0,
			modelCalls: 0
		});
		expect(child.steps.filter((step: { status: string }) => step.status === 'passed')).toHaveLength(
			8
		);
		expect(
			child.actions.filter((a: { action: string }) => a.action === 'run-target-factory:run')
		).toHaveLength(1);
		expect(JSON.stringify(child.actions)).toContain(codeSha256);
		expect(result.receipts).toMatchObject({ [mode]: { receiptPath: path, status: 'passed' } });
	}
	const gate = join(root, 'output/built-factories/TestFactory/steps/gate-exit/gate-exit.ts');
	writeFileSync(
		gate,
		"export async function executeGateExit(){return {exitCode:1,gateResult:'failed'}}"
	);
	const failed = await build(root);
	expect(failed.receipt.stoppedAt).toBe('run-test-factory');
	expect(failed.trace).toEqual(['run-module-unit-tests', 'run-test-factory']);
	expect(failed.outputs['test-factory-result']).toBeUndefined();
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

test('a model reply or invented child summary cannot replace the current run', async () => {
	const passed = { status: 'passed', paidCalls: 0, costUsd: 0 };
	const run = await build(await workspace(), {
		callFactory: async (req) =>
			req.factory === 'TestFactory'
				? { ...passed, factory: 'TestFactory', receipts: { mock: passed, live: passed } }
				: runModuleUnitTestFactory(req, ['mock'])
	});
	expect(run.receipt.stoppedAt).toBe('run-test-factory');
	expect(run.outputs['test-factory-result']).toBeUndefined();
});

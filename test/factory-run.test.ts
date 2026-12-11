import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { runTestFactoryGate } from '../scripts/check-test-factory';
import type { FactoryRunReceipt } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { writeRelayFactory } from './support/factories/factoryRunFixture';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

const INPUTS = { goal: 'Ship the note', trackerItem: 'it-42' };

function relay(flow: string, extra: Record<string, unknown> = {}) {
	const root = repos.make('factory-run-');
	writeRelayFactory(root);
	const modelCaller = vi.fn(async () => ({
		model: 'claude-sonnet-5-5',
		costUsd: 0.05,
		data: { draft: 'live draft' }
	}));
	const outsideAdapter = vi.fn(async (_family: string) => ({ commit: 'abc123' }));
	const run = () =>
		runFactory('Relay', {
			root,
			flow,
			outDir: 'out',
			inputs: INPUTS,
			env: {},
			modelCaller,
			outsideAdapter,
			sleep: async () => undefined,
			...extra
		});
	return { root, run, modelCaller, outsideAdapter };
}

function readReceipt(root: string): FactoryRunReceipt {
	return JSON.parse(readFileSync(join(root, 'out', 'run-receipt.json'), 'utf8'));
}

it('TestFactory exercises a registered factory inside its self-check', async () => {
	const summary = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['TestFactory'],
		modes: ['mock']
	});
	expect(summary.results[0]).toMatchObject({ passed: true, paidCalls: 0 });
});

it('mock run chains outputs from samples, makes zero paid calls and writes the receipt', async () => {
	const { root, run, modelCaller, outsideAdapter } = relay('main', { mock: true });
	const receipt = await run();
	expect(receipt).toMatchObject({ name: 'Relay', flow: 'main', mode: 'mock', status: 'passed' });
	expect(receipt.steps.map((s) => [s.stepId, s.status, s.outputs])).toEqual([
		['brief', 'passed', ['checked-brief']],
		['draft', 'passed', ['draft']],
		['publish', 'passed', ['published']],
		['explode', 'skipped', []],
		['stamp', 'skipped', []],
		['scribble', 'skipped', []],
		['check', 'skipped', []],
		['sneak', 'skipped', []]
	]);
	expect(receipt.paidCalls).toBe(0);
	expect(receipt.costUsd).toBe(0);
	expect(receipt.modelCalls).toBe(1);
	expect(modelCaller).not.toHaveBeenCalled();
	expect(outsideAdapter).not.toHaveBeenCalled();
	expect(receipt.actions.map((a) => [a.stepId, a.action, a.mock])).toEqual([
		['brief', 'tracker:read-item', true],
		['publish', 'git:commit', true]
	]);
	expect(receipt.actions[1].request.message).toBe('sample draft <- Ship the note for it-42');
	expect(readReceipt(root)).toEqual(receipt);
});

it('live run calls the paid model through the ledger and retries an uncoded outside failure', async () => {
	const { run, modelCaller, outsideAdapter } = relay('main');
	let blips = 0;
	outsideAdapter.mockImplementation(async (family: string) => {
		if (family === 'git' && blips++ === 0) throw new Error('network blip');
		return { commit: 'abc123' };
	});
	const receipt = await run();
	expect(receipt.status).toBe('passed');
	expect(receipt.paidCalls).toBe(1);
	expect(receipt.costUsd).toBeCloseTo(0.05);
	expect(modelCaller).toHaveBeenCalledWith(
		expect.objectContaining({ stepId: 'draft', model: 'claude-sonnet-5-5', maxBudgetUsd: 0.2 })
	);
	expect(receipt.steps.find((s) => s.stepId === 'publish')).toMatchObject({
		status: 'passed',
		attempts: 2
	});
	expect(outsideAdapter).toHaveBeenLastCalledWith('git', 'commit', {
		paths: ['draft.md'],
		message: 'live draft <- Ship the note for it-42'
	});
});

it('refuses an outside action the step did not declare', async () => {
	const { run, outsideAdapter } = relay('sneaky', { mock: true });
	const receipt = await run();
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: 'sneak' });
	expect(receipt.steps[1]).toMatchObject({ stepId: 'sneak', status: 'failed', attempts: 1 });
	expect(receipt.steps[1].errorCode).toBe('E_UNDECLARED_ACTION');
	expect(receipt.steps[1].error).toContain('git:push');
	expect(outsideAdapter).not.toHaveBeenCalled();
});

it('mock run refuses an outside action with no scripted $actions reply', async () => {
	const { run, outsideAdapter } = relay('unscripted', { mock: true });
	const receipt = await run();
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: 'stamp' });
	expect(receipt.steps[1]).toMatchObject({ stepId: 'stamp', status: 'failed', attempts: 1 });
	expect(receipt.steps[1].errorCode).toBe('E_UNSCRIPTED_ACTION');
	expect(receipt.steps[1].error).toContain('git:commit');
	expect(outsideAdapter).not.toHaveBeenCalled();
});

it('mock run refuses an outside request the live adapter would not take', async () => {
	const { run, outsideAdapter } = relay('misshapen', { mock: true });
	const receipt = await run();
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: 'scribble' });
	expect(receipt.steps[1]).toMatchObject({ stepId: 'scribble', status: 'failed', attempts: 1 });
	expect(receipt.steps[1].errorCode).toBe('E_BAD_ACTION_REQUEST');
	expect(receipt.steps[1].error).toContain('fs:write-sheet without content');
	expect(outsideAdapter).not.toHaveBeenCalled();
});

it('run supplies the shared factory-spec-schema and the factory budget as step inputs', async () => {
	const { run } = relay('schema', { mock: true });
	const receipt = await run();
	expect(receipt).toMatchObject({ status: 'passed' });
	expect(receipt.steps[1]).toMatchObject({
		stepId: 'check',
		status: 'passed',
		outputs: ['checked']
	});
});

it('a failing step with failurePolicy stop stops the run and the receipt names it', async () => {
	const { root, run } = relay('broken', { mock: true });
	const receipt = await run();
	expect(receipt).toMatchObject({ status: 'failed', stoppedAt: 'explode' });
	expect(receipt.steps.slice(0, 3).map((s) => [s.stepId, s.status, s.errorCode])).toEqual([
		['brief', 'passed', undefined],
		['explode', 'failed', 'E_EXPLODED'],
		['publish', 'skipped', undefined]
	]);
	expect(existsSync(join(root, 'out', 'run-receipt.json'))).toBe(true);
	expect(readReceipt(root).stoppedAt).toBe('explode');
});

it('runs the BuildFactory wave from a Tracker request in mock mode', async () => {
	const summary = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['BuildFactory'],
		modes: ['mock']
	});
	expect(summary.results[0]).toMatchObject({ passed: true, paidCalls: 0 });
});

it('runTestFactoryGate passes DesignFactory in mock mode and rejects missing factories', async () => {
	const pass = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['DesignFactory'],
		modes: ['mock']
	});
	expect(pass.passed).toBe(true);
	expect(pass.results[0]).toMatchObject({
		factory: 'DesignFactory',
		mode: 'mock',
		passed: true,
		paidCalls: 0
	});
	const fail = await runTestFactoryGate({
		root: process.cwd(),
		factories: ['MissingFactory'],
		modes: ['mock']
	});
	expect(fail.passed).toBe(false);
	expect(fail.results[0]?.error).toContain('E_TARGET_NOT_FOUND');
	const root = repos.make('test-factory-planted-');
	for (const parent of ['designs/factories', 'output/built-factories']) {
		cpSync(join(process.cwd(), parent, 'TestFactory'), join(root, parent, 'TestFactory'), {
			recursive: true
		});
	}
	writeTargetFixture(
		root,
		'designs/factories/Planted/factory.json',
		JSON.stringify({
			name: 'Planted',
			schemaVersion: 1,
			steps: [{ id: 'fail', kind: 'code', inputs: [], outputs: ['done'] }]
		})
	);
	writeTargetFixture(
		root,
		'output/built-factories/Planted/steps/fail/fail.ts',
		'export async function executeFail() { throw new Error("planted target failure"); }'
	);
	const planted = await runTestFactoryGate({ root, factories: ['Planted'], modes: ['mock'] });
	expect(planted.results[0]).toMatchObject({
		passed: false,
		paidCalls: 0,
		error: 'planted target failure'
	});
});

function writeTargetFixture(root: string, rel: string, content: string): void {
	const path = join(root, rel);
	mkdirSync(join(path, '..'), { recursive: true });
	writeFileSync(path, content, 'utf8');
}

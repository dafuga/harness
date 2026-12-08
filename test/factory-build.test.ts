import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
	FACTORY_BUILD_EFFORT,
	FACTORY_BUILD_MODEL,
	buildFactoryTaskPrompt,
	judgeAiStepReplay,
	readBuiltFactoriesCount,
	runFactoryBuild
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { runFactoryPlan } from '../src/commands/development-tooling/factory-command/factoryPlanRunner';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
	const dir = mkdtempSync(join(tmpdir(), prefix));
	tempDirs.push(dir);
	return dir;
}
function writeDoorLockDesign(root: string): void {
	const dir = join(root, 'designs/factories/DoorLock');
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'factory.json'), JSON.stringify(loadDoorLockFixture(), null, '\t'));
}
afterEach(() => {
	while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

it('gives each step a kind-specific goal, outputs, and errors without hard-coded UI markup', () => {
	const prompt = buildFactoryTaskPrompt({
		name: 'VerifyPin',
		stepId: 'verify-pin',
		unitId: 'service.doorlock-verify-pin',
		unitKind: 'service',
		reuseMark: 'factory-specific',
		contract: {
			responsibility: 'Check submitted PIN code',
			inputs: ['doorId', 'pinCode'],
			outputs: ['pinValid', 'attemptCount'],
			errors: ['INVALID_PIN']
		},
		dependsOn: ['read-sensor'],
		designRowsCovered: ['step:verify-pin'],
		judgeRows: [],
		proof: 'call, failure'
	});
	expect(prompt).toContain('service');
	expect(prompt).toContain('pinValid');
	expect(prompt).toContain('INVALID_PIN');
	expect(prompt.toLowerCase()).not.toContain('render');
	expect(prompt.toLowerCase()).not.toContain('markup');
});

it('judges AI steps the #1255 way: checks tools, inputs, and output shape, never wording', () => {
	const row = {
		id: 'decide-unlock:ai-success',
		lane: 'ai-replay' as const,
		description: 'Scripted replay for decide-unlock',
		scenario: 'success' as const,
		checkMode: 'tools-inputs-shape' as const,
		expectedTools: ['read-sensor', 'verify-pin'],
		expectedOutputFields: ['allowAction', 'targetBoltState', 'reason']
	};
	const passA = judgeAiStepReplay(row, {
		scenario: 'success',
		toolsCalled: ['read-sensor', 'verify-pin'],
		toolInputs: { 'read-sensor': { doorId: 'front' }, 'verify-pin': { pinCode: '1234' } },
		output: { allowAction: true, targetBoltState: 'unlocked', reason: 'PIN matched' },
		wording: 'Sure thing, unlocking the front door now!'
	});
	const passB = judgeAiStepReplay(row, {
		scenario: 'success',
		toolsCalled: ['read-sensor', 'verify-pin'],
		toolInputs: { 'read-sensor': { doorId: 'front' }, 'verify-pin': { pinCode: '1234' } },
		output: { allowAction: true, targetBoltState: 'unlocked', reason: 'Authorized' },
		wording: 'Completely different phrasing that must still pass.'
	});
	const wrongTools = judgeAiStepReplay(row, {
		scenario: 'success',
		toolsCalled: ['read-sensor'],
		toolInputs: { 'read-sensor': { doorId: 'front' } },
		output: { allowAction: true, targetBoltState: 'unlocked', reason: 'Skipped PIN' },
		wording: 'Unlocked'
	});
	expect(passA.passed).toBe(true);
	expect(passB.passed).toBe(true);
	expect(wrongTools.passed).toBe(false);
	expect(wrongTools.reason).toContain('verify-pin');
});

it('fails a deliberately wrong step on the right lane and sorts it without hand-fixing', async () => {
	const root = makeTempDir('factory-build-wrong-');
	writeDoorLockDesign(root);
	const receipt = await runFactoryBuild('DoorLock', {
		root,
		mock: true,
		injectFailure: { stepId: 'verify-pin', lane: 'call', reason: 'Returned wrong pinValid field' }
	});
	expect(receipt.status).toBe('failed');
	expect(receipt.costUsd).toBe(0);
	const failed = receipt.steps.find((s) => s.stepId === 'verify-pin');
	expect(failed?.status).toBe('failed');
	expect(failed?.attempts).toBe(2);
	expect(failed?.failedLane).toBe('call');
	expect(failed?.failureSort?.handFixed).toBe(false);
	expect(failed?.failureSort?.spentStep).toMatch(/^Spent [2-8]$/);
});

it('opens a tool-fix item for the plan writer when claude-haiku-5-5 max finds a row contradicts design', async () => {
	const root = makeTempDir('factory-build-contradiction-');
	writeDoorLockDesign(root);
	const plan = await runFactoryPlan('DoorLock', { root, mock: true, skipPngRender: true });
	const calls: Array<{ role: string; model: string; effort: string }> = [];

	const receipt = await runFactoryBuild('DoorLock', {
		root,
		plan,
		injectFailure: { stepId: 'verify-pin', lane: 'call', reason: 'Row expects unsupported field' },
		modelCaller: async (req) => {
			calls.push({ role: req.role, model: req.model, effort: req.effort });
			if (req.role === 'contradiction-review') {
				return {
					model: req.model,
					costUsd: 0.01,
					data: { contradictsDesign: true, reason: 'Judge row contradicts factory.json interface.' }
				};
			}
			return { model: req.model, costUsd: 0.01, data: { code: '// generated step code\n' } };
		}
	});

	expect(calls.some((c) => c.role === 'contradiction-review')).toBe(true);
	for (const call of calls) {
		expect(call.model).toBe(FACTORY_BUILD_MODEL);
		expect(call.effort).toBe(FACTORY_BUILD_EFFORT);
	}
	const failed = receipt.steps.find((s) => s.stepId === 'verify-pin');
	expect(failed?.toolFixItem?.target).toBe('plan-writer');
	expect(failed?.toolFixItem?.model).toBe('claude-haiku-5-5');
	expect(failed?.toolFixItem?.effort).toBe('max');
});

it('records workload evidence, zero paid calls in mock mode, and increments factoriesBuilt count', async () => {
	const root = makeTempDir('factory-build-status-');
	writeDoorLockDesign(root);
	expect(readBuiltFactoriesCount(root)).toBe(0);

	const receipt = await runFactoryBuild('DoorLock', { root, mock: true });
	expect(receipt.status).toBe('complete');
	expect(receipt.costUsd).toBe(0);
	expect(receipt.paidCalls).toBe(0);
	expect(receipt.judgeHash).toMatch(/^[a-f0-9]{64}$/);
	for (const step of receipt.steps) {
		expect(step.workload.durationMs).toBeGreaterThanOrEqual(0);
		expect(step.workload.memoryBytes).toBeGreaterThanOrEqual(0);
		expect(step.workload.gated).toBe(false);
	}
	expect(readBuiltFactoriesCount(root)).toBe(1);
	const registry = JSON.parse(readFileSync(join(root, 'harness.build.registry.json'), 'utf8')) as {
		parts: Record<string, { status: string }>;
	};
	expect(Object.values(registry.parts).every((p) => p.status === 'built')).toBe(true);
});

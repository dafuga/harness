import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
	FACTORY_PLAN_EFFORT,
	FACTORY_PLAN_MODEL,
	checkPlanCoverage,
	compareFactoryPlanApproval,
	registerFactoryPartsInRegistry,
	runFactoryPlan
} from '../src/commands/development-tooling/factory-command/factoryPlanRunner';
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

it('plans DoorLock offline in mock mode with contracts, AI-step #1255 judge rows, and sorted review table', async () => {
	const root = makeTempDir('factory-plan-mock-');
	writeDoorLockDesign(root);

	const receipt = await runFactoryPlan('DoorLock', { root, mock: true, skipPngRender: true });
	expect(receipt.mode).toBe('MOCK');
	expect(receipt.costUsd).toBe(0);
	expect(receipt.model).toBe(FACTORY_PLAN_MODEL);
	expect(receipt.effort).toBe(FACTORY_PLAN_EFFORT);
	expect(receipt.coverage.complete).toBe(true);
	expect(receipt.coverage.uncoveredRows).toEqual([]);
	expect(receipt.parts.length).toBeGreaterThanOrEqual(5);

	const aiPart = receipt.parts.find((part) => part.stepId === 'decide-unlock');
	expect(aiPart).toBeTruthy();
	expect(aiPart?.judgeRows.some((row) => row.lane === 'ai-replay')).toBe(true);
	const aiRow = aiPart?.judgeRows.find((row) => row.lane === 'ai-replay');
	expect(aiRow?.checkMode).toBe('tools-inputs-shape');
	expect(receipt.review.question).toMatch(/^Review the plan \([a-f0-9]{12}\)\?$/);
});

it('refuses a plan with any uncovered design row', () => {
	const spec = loadDoorLockFixture();
	const coverage = checkPlanCoverage(spec, [
		{
			name: 'ReadSensor',
			stepId: 'read-sensor',
			unitId: 'adapter.door-lock-read-sensor',
			unitKind: 'adapter',
			reuseMark: 'factory-specific',
			contract: {
				responsibility: 'Read sensor',
				inputs: ['doorId'],
				outputs: ['boltState'],
				errors: []
			},
			dependsOn: [],
			designRowsCovered: ['step:read-sensor'],
			judgeRows: [],
			proof: 'call'
		}
	]);
	expect(coverage.complete).toBe(false);
	expect(coverage.uncoveredRows).toContain('step:actuate-lock');
	expect(coverage.uncoveredRows).toContain('failure:lock-actuator.set');
});

it('pins every live model call (split, parallel part-contract, plan-review) to claude-haiku-5-5 max', async () => {
	const root = makeTempDir('factory-plan-live-');
	writeDoorLockDesign(root);
	const calls: Array<{ role: string; model: string; effort: string }> = [];

	const receipt = await runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		modelCaller: async (req) => {
			calls.push({ role: req.role, model: req.model, effort: req.effort });
			return { model: req.model, costUsd: 0.01, data: req.defaultData };
		}
	});

	expect(calls[0]?.role).toBe('split');
	expect(calls[calls.length - 1]?.role).toBe('plan-review');
	expect(calls.filter((c) => c.role === 'part-contract').length).toBe(receipt.parts.length);
	for (const call of calls) {
		expect(call.model).toBe('claude-haiku-5-5');
		expect(call.effort).toBe('max');
	}
});

it('applies first-writer-wins in harness.build.registry.json and promotes a part needed by a second factory to new-shared', () => {
	const root = makeTempDir('factory-plan-registry-');
	const registryPath = join(root, 'harness.build.registry.json');
	const part = {
		name: 'VerifyPin',
		stepId: 'verify-pin',
		unitId: 'service.pin-verifier',
		unitKind: 'service' as const,
		reuseMark: 'factory-specific' as const,
		contract: {
			responsibility: 'Original PIN verifier contract',
			inputs: ['doorId', 'pinCode'],
			outputs: ['pinValid'],
			errors: ['INVALID_PIN']
		},
		dependsOn: [],
		designRowsCovered: ['step:verify-pin'],
		judgeRows: [],
		proof: 'call'
	};

	const first = registerFactoryPartsInRegistry(registryPath, 'DoorLock', [part]);
	expect(first[0].reuseMark).toBe('factory-specific');

	const second = registerFactoryPartsInRegistry(registryPath, 'GarageLock', [
		{
			...part,
			contract: { ...part.contract, responsibility: 'Second factory attempt to overwrite' }
		}
	]);
	expect(second[0].reuseMark).toBe('new-shared');
	expect(second[0].contract.responsibility).toBe('Original PIN verifier contract');
});

it('requires re-approval when contract/coverage changes, but skips re-approval for judge-row wording changes', async () => {
	const root = makeTempDir('factory-plan-reapproval-');
	writeDoorLockDesign(root);
	const base = await runFactoryPlan('DoorLock', { root, mock: true, skipPngRender: true });

	const wordingOnly = JSON.parse(JSON.stringify(base)) as typeof base;
	wordingOnly.parts[0].judgeRows[0].description += ' (clarified wording)';
	const diffWording = compareFactoryPlanApproval(base, wordingOnly);
	expect(diffWording.needsReapproval).toBe(false);
	expect(diffWording.judgeOnlyChanges.length).toBe(1);

	const contractChanged = JSON.parse(JSON.stringify(base)) as typeof base;
	contractChanged.parts[0].contract.responsibility = 'Changed contract responsibility';
	const diffContract = compareFactoryPlanApproval(base, contractChanged);
	expect(diffContract.needsReapproval).toBe(true);
});

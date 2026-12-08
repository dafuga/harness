import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { factoryAiModelConfig } from '../src/configs/agents-providers/factoryAiModelConfig';
import {
	FACTORY_PLAN_EFFORT,
	FACTORY_PLAN_MODEL,
	approveFactoryPlan,
	checkPlanCoverage,
	compareFactoryPlanApproval,
	partContractReply,
	readApprovedFactoryPlan,
	registerFactoryPartsInRegistry,
	runFactoryPlan
} from '../src/commands/development-tooling/factory-command/factoryPlanRunner';
import { synthesizeFactoryParts } from '../src/commands/development-tooling/factory-command/factoryPlanSynthesis';
import type { FactoryPlanModelRequest } from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import { createFakeAskNotifier } from '../src/services/planning-collaboration/factory-review-service/commitAndAsk';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import {
	DOOR_LOCK_DESIGN,
	DOOR_LOCK_PLAN,
	approveDoorLockDesign,
	scriptedPlanCaller,
	sixStepDoorLock
} from './support/factories/factoryPlanRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

function approvedRepo(prefix: string, spec = loadDoorLockFixture()): string {
	const root = repos.make(prefix);
	approveDoorLockDesign(root, spec);
	return root;
}

function mockPlan(root: string) {
	return runFactoryPlan('DoorLock', { root, mock: true, skipPngRender: true, item: 'it-980' });
}

/** Live-path run with a fake model whose reply for each part is `edit(validReply)`. */
function livePlan(root: string, edit: (reply: Record<string, unknown>) => unknown = (r) => r) {
	const parts = synthesizeFactoryParts(loadDoorLockFixture());
	const reply = (request: FactoryPlanModelRequest) => {
		const part = parts.find((candidate) => candidate.unitId === request.unitId)!;
		return edit(partContractReply(part) as Record<string, unknown>);
	};
	const scripted = scriptedPlanCaller(reply);
	const run = runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		item: 'it-980',
		notifier: createFakeAskNotifier(),
		modelCaller: scripted.caller
	});
	return { run, scripted };
}

it('plans DoorLock offline in mock mode with contracts, AI-step #1255 judge rows, and sorted review table', async () => {
	const root = approvedRepo('factory-plan-mock-');

	const receipt = await mockPlan(root);
	expect(receipt.mode).toBe('MOCK');
	expect(receipt.costUsd).toBe(0);
	expect(receipt.model).toBe(FACTORY_PLAN_MODEL);
	expect(receipt.effort).toBe(FACTORY_PLAN_EFFORT);
	expect(receipt.modelCalls).toHaveLength(receipt.parts.length);
	expect(receipt.paidCalls).toBe(0);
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

it('reads factory.json only while approved.json pins it (not-approved, changed-since-approval)', async () => {
	const unapproved = repos.make('factory-plan-unapproved-');
	approveDoorLockDesign(unapproved);
	const approval = join(unapproved, 'designs/factories/DoorLock/approved.json');
	rmSync(approval);
	await expect(mockPlan(unapproved)).rejects.toThrow(/not-approved/);

	const edited = approvedRepo('factory-plan-edited-');
	appendFileSync(join(edited, DOOR_LOCK_DESIGN), '\n');
	await expect(mockPlan(edited)).rejects.toThrow(/changed-since-approval/);
});

it('plans one part per step with the step ids and no split call', () => {
	const spec = sixStepDoorLock();
	const parts = synthesizeFactoryParts(spec);
	expect(parts).toHaveLength(6);
	expect(parts.map((part) => part.stepId)).toEqual(spec.steps.map((step) => step.id));
});

it('sends one parallel Sonnet 5.5 high contract call per part and accepts a valid reply', async () => {
	const root = approvedRepo('factory-plan-live-', sixStepDoorLock());
	const parts = synthesizeFactoryParts(sixStepDoorLock());
	const scripted = scriptedPlanCaller((request) =>
		partContractReply(parts.find((part) => part.unitId === request.unitId)!)
	);
	const receipt = await runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		item: 'it-980',
		notifier: createFakeAskNotifier(),
		modelCaller: scripted.caller
	});

	expect(receipt.parts.map((part) => part.stepId).sort()).toEqual(
		sixStepDoorLock()
			.steps.map((step) => step.id)
			.sort()
	);
	expect(scripted.calls).toHaveLength(6);
	expect(scripted.stats.maxInFlight).toBe(6);
	for (const call of scripted.calls) {
		expect(call.role).toBe('part-contract');
		expect(call.model).toBe(factoryAiModelConfig.model);
		expect(call.effort).toBe(factoryAiModelConfig.effort);
	}
	expect(receipt.paidCalls).toBe(6);
	const decide = receipt.parts.find((part) => part.stepId === 'decide-unlock')!;
	expect(decide.judgeRows).toEqual(
		(
			partContractReply(parts.find((part) => part.stepId === 'decide-unlock')!) as {
				testRows: unknown[];
			}
		).testRows
	);
});

it('refuses a bad-shape reply, an unknown field and a row using an input the part lacks', async () => {
	const missing = livePlan(approvedRepo('factory-plan-shape-'), ({ testRows, ...rest }) => rest);
	await expect(missing.run).rejects.toThrow(/bad-shape/);

	const extra = livePlan(approvedRepo('factory-plan-extra-'), (r) => ({ ...r, verdict: 'ok' }));
	await expect(extra.run).rejects.toThrow(/unknown-field/);

	const foreign = livePlan(approvedRepo('factory-plan-row-'), (reply) => {
		const rows = reply.testRows as Array<{ inputs: string[] }>;
		rows[0].inputs = [...rows[0].inputs, 'masterKey'];
		return reply;
	});
	await expect(foreign.run).rejects.toThrow(/bad-row.*masterKey/);
});

it('commits plan.json, asks once and records approval with the plan hash that build reads', async () => {
	const root = approvedRepo('factory-plan-approve-');
	const receipt = await mockPlan(root);
	expect(receipt.ask.notifier).toBe('fake');
	expect(receipt.ask.sent).toHaveLength(1);
	expect(git(root, 'show', '--name-only', '--format=', receipt.ask.commit)).toBe(DOOR_LOCK_PLAN);
	expect(() => readApprovedFactoryPlan('DoorLock', root)).toThrow(/not-approved/);

	const record = await approveFactoryPlan('DoorLock', { root, commit: receipt.ask.commit });
	const sha256 = createHash('sha256')
		.update(readFileSync(join(root, DOOR_LOCK_PLAN)))
		.digest('hex');
	expect(record).toEqual({
		commit: receipt.ask.commit,
		path: DOOR_LOCK_PLAN,
		sha256,
		planHash: receipt.approvalHash
	});
	expect(readApprovedFactoryPlan('DoorLock', root).approvalHash).toBe(receipt.approvalHash);

	appendFileSync(join(root, DOOR_LOCK_PLAN), '\n');
	expect(() => readApprovedFactoryPlan('DoorLock', root)).toThrow(/changed-since-approval/);
});

it('applies first-writer-wins in harness.build.registry.json and promotes a part needed by a second factory to new-shared', () => {
	const root = repos.make('factory-plan-registry-');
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
	const root = approvedRepo('factory-plan-reapproval-');
	const base = await mockPlan(root);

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

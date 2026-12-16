import { factoryRunDeps } from '../src/commands/development-tooling/factory-command/factoryRunDeps';
import {
	readRunSpec,
	loadRunStep
} from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import { afterEach, expect, it } from 'vitest';
import {
	FACTORY_BUILD_MODEL,
	FACTORY_BUILD_MODEL_LADDER,
	mockStepCode,
	runFactoryBuild
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import type { FactoryBuildModelRequest } from '../src/commands/development-tooling/factory-command/factoryBuild.types';
import { createFakeIssueOpener } from '../src/commands/development-tooling/factory-command/factoryBuildIssue';
import { createFakePrRunner } from '../src/services/development-tooling/factory-pr-service/openFactoryPr';
import { approvedPlanRepo, readDoorLockPlan } from './support/factories/factoryBuildRepo';
import { factoryRepos } from './support/factories/factoryDesignRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

it('starts on muse-ember-1.1 and stops at --max-model without calling Claude', async () => {
	const root = await approvedPlanRepo(repos.make('factory-build-ladder-cap-'));
	const parts = readDoorLockPlan(root).parts;
	expect(FACTORY_BUILD_MODEL).toBe('muse-ember-1.1');
	expect(FACTORY_BUILD_MODEL_LADDER[0].model).toBe('muse-ember-1.1');
	const seen: string[] = [];
	const receipt = await runFactoryBuild('DoorLock', {
		root,
		parts: 1,
		maxModel: 'muse-ember-1.1',
		prRunner: createFakePrRunner(''),
		issueOpener: createFakeIssueOpener(),
		modelCaller: async (req: FactoryBuildModelRequest) => {
			seen.push(req.model);
			const part = parts.find((p) => p.unitId === req.unitId)!;
			return { model: req.model, costUsd: 0.01, data: { code: mockStepCode(part) } };
		}
	});
	expect(receipt.status).toBe('partial');
	expect(seen).toEqual(['muse-ember-1.1']);
	expect(seen.some((m) => m.startsWith('claude-'))).toBe(false);
});

it('retries Muse schema failures on Ember before failing when capped at Ember', async () => {
	const root = await approvedPlanRepo(repos.make('factory-build-ladder-retry-'));
	const parts = readDoorLockPlan(root).parts;
	const calls: string[] = [];
	const receipt = await runFactoryBuild('DoorLock', {
		root,
		parts: 1,
		maxModel: 'muse-ember-1.1',
		prRunner: createFakePrRunner(''),
		issueOpener: createFakeIssueOpener(),
		modelCaller: async (req: FactoryBuildModelRequest) => {
			calls.push(req.model);
			if (calls.length === 1) {
				throw Object.assign(new Error('E_MUSE_BAD_OUTPUT: missing code'), {
					code: 'E_MUSE_BAD_OUTPUT'
				});
			}
			const part = parts.find((p) => p.unitId === req.unitId)!;
			return { model: req.model, costUsd: 0.01, data: { code: mockStepCode(part) } };
		}
	});
	expect(receipt.status).toBe('partial');
	expect(calls).toEqual(['muse-ember-1.1', 'muse-ember-1.1']);
});

it('records the model and cost from the injected build caller', async () => {
	const root = await approvedPlanRepo(repos.make('factory-build-injected-'));
	const parts = readDoorLockPlan(root).parts;
	const received: string[] = [];
	const res = await runFactoryBuild('DoorLock', {
		root,
		parts: 1,
		model: 'muse-ember-1.1',
		prRunner: createFakePrRunner(''),
		issueOpener: createFakeIssueOpener(),
		modelCaller: async (req) => {
			received.push(req.model);
			const part = parts.find((p) => p.unitId === req.unitId)!;
			return { model: req.model, costUsd: 0.005, data: { code: mockStepCode(part) } };
		}
	});
	expect(res.status).toBe('partial');
	expect(received).toEqual(['muse-ember-1.1']);
	expect(res.costUsd).toBe(0.005);
});

const landed = { target: 'fixture', parts: ['shell'] };
const input = {
	'landed-parts': landed,
	'tracker-item': 'Earlier run failed. This is unrelated history.',
	'ui-part-code': 'private candidate text',
	childChecks: { live: 'failed' }
};

it('checks declared child receipts before reviewing a built UI module', async () => {
	const step = readRunSpec(process.cwd(), 'UIBuildFactory').steps.find(
		(s) => s.id === 'run-test-factory'
	);
	if (!step) throw new Error('Missing TestFactory call');
	const { fn, actions } = await loadRunStep('output/built-factories/UIBuildFactory/steps', step);
	const trace: string[] = [];
	const invoke = (status: string, review = true, missing = false) =>
		fn(
			input,
			factoryRunDeps({
				step,
				actions,
				mock: false,
				testActions: new Set(),
				tally: { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] },
				outsideAdapter: async () => {
					throw Error('No external actions');
				},
				callFactory: async (request) => {
					trace.push('child');
					expect(request.inputs).toEqual(input);
					expect(request.modes).toEqual(['mock', 'live']);
					return {
						factory: 'TestFactory',
						status: 'passed',
						receipts: {
							mock: { status: 'passed' },
							live: missing ? undefined : { status, receiptPath: 'private' }
						}
					};
				},
				paidModel: async ({ facts }) => {
					trace.push('review');
					expect(facts).toEqual({
						'landed-parts': landed,
						childChecks: { mock: 'passed', live: 'passed' }
					});
					expect(JSON.stringify(facts)).not.toContain('private');
					return { 'test-factory-result': { ok: review, passed: review } };
				}
			})
		);
	await expect(invoke('passed')).resolves.toMatchObject({
		'test-factory-result': { passed: true }
	});
	expect(trace).toEqual(['child', 'review']);
	await expect(invoke('failed')).rejects.toMatchObject({ code: 'E_SUB_FACTORY_FAILED' });
	await expect(invoke('passed', true, true)).rejects.toMatchObject({
		code: 'E_SUB_FACTORY_FAILED'
	});
	await expect(invoke('passed', false)).rejects.toMatchObject({ code: 'TEST_FACTORY_FAILED' });
	expect(trace).toEqual(['child', 'review', 'child', 'child', 'child', 'review']);
});

it('binds the scripted tracker item before the live UI gate writes its initial receipt', async () => {
	const steps = readRunSpec(process.cwd(), 'UIBuildFactory').steps;
	const fail = async () => {
		throw Error('Unexpected host or model call');
	};
	const request = {
		item: 'UI-1042',
		name: 'ui-build-factory',
		from: 'main',
		parts: ['shell'],
		target: 'production-web',
		mode: 'resume',
		concurrency: 1,
		mock: false
	};
	async function run(id: string, values: unknown, replay = true) {
		if (!values || typeof values !== 'object' || Array.isArray(values))
			throw Error('Invalid step result');
		const step = steps.find((s) => s.id === id)!;
		const { fn, actions } = await loadRunStep('output/built-factories/UIBuildFactory/steps', step);
		return fn(
			{ 'validated-request': request, ...values },
			factoryRunDeps({
				step,
				actions,
				mock: false,
				testActions: replay ? new Set<string>() : undefined,
				tally: { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] },
				outsideAdapter: replay ? fail : async () => ({ content: '{{item}}: real reply' }),
				paidModel: fail,
				callFactory: fail
			})
		);
	}
	const result = await run('resolve-tracker-item', {});
	await expect(run('write-initial-receipt', result)).resolves.toHaveProperty('initial-receipt');
	expect(result).toEqual({ 'tracker-item': 'UI-1042: MOCK build' });
	const real = await run('resolve-tracker-item', {}, false);
	expect(real).toEqual({ 'tracker-item': '{{item}}: real reply' });
	await expect(run('write-initial-receipt', real)).rejects.toMatchObject({
		code: 'TRACKER_ITEM_NOT_FOUND'
	});
});

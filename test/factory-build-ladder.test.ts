import { uiTestBinding, uiTestRow } from './support/factories/uiCodeReply';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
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

it('checks declared child receipts before reviewing a built UI module', async () => {
	const step = readRunSpec(process.cwd(), 'UIBuildFactory').steps.find(
		(s) => s.id === 'run-test-factory'
	);
	if (!step) throw new Error('Missing TestFactory call');
	const { fn, actions } = await loadRunStep('output/built-factories/UIBuildFactory/steps', step);
	const trace: string[] = [];
	const input = { 'landed-parts': { target: 'fixture', parts: ['shell'] } };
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
					expect(facts.childChecks).toEqual({ mock: 'passed', live: 'passed' });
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

function buildFixture(count: number) {
	const rows = ['Header', 'Summary', 'Details'].slice(0, count).map((part, i) => {
		const componentName = i < 2 ? 'Account' : 'Info';
		const path = 'packages/reports/src/' + componentName + '.svelte';
		return uiTestRow(path, part, 'a'.repeat(64));
	});
	const targets = [...new Set(rows.map((r) => r.path))];
	const files = targets.map((path) => ({
		path,
		content: rows
			.filter((r) => r.path === path)
			.map((r) => '<section data-part="' + r.part + '"></section>')
			.join('')
	}));
	return { rows, targets, files, data: { 'ui-part-code': JSON.stringify({ files }) } };
}

it.each([1, 3])('serializes files for %i build rows', async (count) => {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === 'code-part')!;
	const dir = 'output/built-factories/UIBuildFactory/steps';
	const { fn, actions, model } = await loadRunStep(dir, step);
	const tally = { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] };
	const { rows, targets, files, data } = buildFixture(count);
	const paidModel = paidStepModel(
		{
			uiCodeFacts: uiTestBinding(rows),
			spec,
			tally,
			ledger: runLedger(spec),
			caller: async ({ prompt, model, schema }) => {
				expect(prompt).not.toContain('Code one UI part');
				expect(prompt).not.toContain('export function ShellPart');
				for (const term of [
					'one JSON object',
					'distinct prepared .svelte path',
					'data-part="<exact name>"',
					'design instruction',
					'No markdown',
					'files',
					'every judge row',
					...targets
				])
					expect(prompt).toContain(term);
				expect(schema.safeParse({ 'ui-part-code': { files } }).success).toBe(false);
				expect(schema.safeParse(data).success).toBe(false);
				return { data: schema.parse({ files }), model, costUsd: 0 };
			}
		},
		step,
		undefined,
		model?.reply
	);
	const deps = factoryRunDeps({
		step,
		tally,
		actions,
		mock: false,
		paidModel,
		testActions: new Set(),
		outsideAdapter: () => Promise.reject(Error('No external actions'))
	});
	await expect(
		fn({ 'judge-rows': rows, 'prepared-targets': rows, 'wave-work': { items: rows } }, deps)
	).resolves.toEqual(data);
	expect(tally.modelCalls).toBe(1);
});

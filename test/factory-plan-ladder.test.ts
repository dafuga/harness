import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import * as loader from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import { afterEach, expect, it, vi } from 'vitest';
import {
	partContractReply,
	runFactoryPlan
} from '../src/commands/development-tooling/factory-command/factoryPlanRunner';
import { synthesizeFactoryParts } from '../src/commands/development-tooling/factory-command/factoryPlanSynthesis';
import { createFakeAskNotifier } from '../src/services/planning-collaboration/factory-review-service/commitAndAsk';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { approveDoorLockDesign, scriptedPlanCaller } from './support/factories/factoryPlanRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

function setupRepo(prefix: string) {
	const root = repos.make(prefix);
	const spec = loadDoorLockFixture();
	approveDoorLockDesign(root, spec);
	return { root, spec, parts: synthesizeFactoryParts(spec) };
}

it('starts plan-factory AI contract calls on muse-ember-1.1 with zero Claude calls', async () => {
	const { root, parts } = setupRepo('factory-plan-ladder-ember-');
	const scripted = scriptedPlanCaller((req) => {
		const part = parts.find((candidate) => candidate.unitId === req.unitId)!;
		return partContractReply(part);
	});

	const receipt = await runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		item: 'it-1542',
		notifier: createFakeAskNotifier(),
		modelCaller: scripted.caller
	});

	expect(receipt.model).toBe('muse-ember-1.1');
	expect(receipt.effort).toBe('medium');
	expect(scripted.calls).toHaveLength(parts.length);
	for (const call of scripted.calls) {
		expect(call.model).toBe('muse-ember-1.1');
		expect(call.effort).toBe('medium');
	}
	expect(receipt.paidCalls).toBe(parts.length);
});

it('climbs the model ladder Ember -> Haiku max -> Sonnet medium on failure or bad reply', async () => {
	const { root, parts } = setupRepo('factory-plan-ladder-climb-');
	const firstUnit = parts[0].unitId;
	const attempted: Array<{ unitId: string; model: string; effort: string }> = [];

	const receipt = await runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		item: 'it-1542',
		notifier: createFakeAskNotifier(),
		modelCaller: async (req) => {
			attempted.push({ unitId: req.unitId, model: req.model, effort: req.effort });
			const part = parts.find((candidate) => candidate.unitId === req.unitId)!;
			if (req.unitId === firstUnit && req.model === 'muse-ember-1.1') {
				throw new Error('ember transient failure');
			}
			if (req.unitId === firstUnit && req.model === 'claude-haiku-5-5') {
				return { model: req.model, costUsd: 0.01, data: { inputs: [] } };
			}
			return { model: req.model, costUsd: 0.01, data: partContractReply(part) };
		}
	});

	const firstAttempts = attempted.filter((entry) => entry.unitId === firstUnit);
	expect(firstAttempts).toEqual([
		{ unitId: firstUnit, model: 'muse-ember-1.1', effort: 'medium' },
		{ unitId: firstUnit, model: 'claude-haiku-5-5', effort: 'max' },
		{ unitId: firstUnit, model: 'claude-sonnet-5-5', effort: 'medium' }
	]);
	expect(receipt.coverage.complete).toBe(true);
});

it('caps the ladder at muse-ember-1.1 via maxModel, model, or HARNESS_FACTORY_MAX_MODEL with zero Claude calls', async () => {
	const modes = [
		{ maxModel: 'muse-ember-1.1' },
		{ model: 'muse-ember-1.1' },
		{ env: { HARNESS_FACTORY_MAX_MODEL: 'muse-ember-1.1' } }
	];

	for (const [idx, override] of modes.entries()) {
		const { root } = setupRepo(`factory-plan-ladder-cap-${idx}-`);
		const seenModels: string[] = [];
		await expect(
			runFactoryPlan('DoorLock', {
				root,
				skipPngRender: true,
				item: 'it-1542',
				notifier: createFakeAskNotifier(),
				...override,
				modelCaller: async (req) => {
					seenModels.push(req.model);
					throw new Error('ember failed');
				}
			})
		).rejects.toThrow(/ember failed/);
		expect(seenModels.length).toBeGreaterThan(0);
		expect(seenModels.every((m) => m === 'muse-ember-1.1')).toBe(true);
	}
});

it('refuses an unknown maxModel that is not in the model ladder', async () => {
	const { root } = setupRepo('factory-plan-ladder-invalid-cap-');
	await expect(
		runFactoryPlan('DoorLock', {
			root,
			mock: true,
			skipPngRender: true,
			maxModel: 'nonexistent-model'
		})
	).rejects.toThrow(/invalid-max-model/);
});

it('passes each plan request to the injected model caller', async () => {
	const { root, parts } = setupRepo('factory-plan-ladder-muse-');
	const callStructured = vi.fn(async (req: { model: string; prompt: string }) => {
		const part = parts.find((candidate) => req.prompt.includes(candidate.unitId))!;
		return {
			model: req.model,
			costUsd: 0.002,
			data: partContractReply(part)
		};
	});

	const receipt = await runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		item: 'it-1542',
		notifier: createFakeAskNotifier(),
		modelCaller: callStructured
	});

	expect(callStructured).toHaveBeenCalledTimes(parts.length);
	expect(callStructured.mock.calls[0]?.[0]).toMatchObject({ model: 'muse-ember-1.1' });
	expect(receipt.model).toBe('muse-ember-1.1');
	expect(receipt.paidCalls).toBe(parts.length);
});

it('runs mock mode on Ember with zero paid calls and zero cost', async () => {
	const { root } = setupRepo('factory-plan-ladder-mock-');
	const receipt = await runFactoryPlan('DoorLock', {
		root,
		mock: true,
		skipPngRender: true,
		item: 'it-1542',
		maxModel: 'muse-ember-1.1'
	});

	expect(receipt.mode).toBe('MOCK');
	expect(receipt.model).toBe('muse-ember-1.1');
	expect(receipt.effort).toBe('medium');
	expect(receipt.paidCalls).toBe(0);
	expect(receipt.costUsd).toBe(0);
	expect(receipt.modelCalls.every((call) => call.model === 'muse-ember-1.1' && !call.paid)).toBe(
		true
	);
});

it('passes current crop facts to the schema and omits stale sample keys', async () => {
	const spec = loader.readRunSpec(process.cwd(), 'UIPlanFactory');
	const step = spec.steps.find((s) => s.id === 'select-and-crop')!;
	const facts = {
		'plan-sections output': [{ id: 'upcoming' }],
		'plan-shared output': [{ name: 'AccountBadge' }],
		'DOM element inventory': [{ selector: '.upcoming' }],
		'rendered artboard': { artboardId: 'account-wide', width: 960, height: 540 }
	};
	const fields = vi.spyOn(loader, 'stepFields');
	try {
		const tally = { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] };
		const example = { 'union bounding box crops': { 'stale-sample-hero': { x: 0 } } };
		const call = paidStepModel(
			{
				spec,
				tally,
				ledger: runLedger(spec),
				caller: async ({ prompt, model }) => {
					expect(prompt).not.toContain('stale-sample-hero');
					for (const term of [
						'flat maps',
						'section id',
						'shared name',
						'selector',
						'artboardId',
						'integer pixel',
						'x, y, width, height',
						'account-wide',
						'upcoming',
						'AccountBadge',
						...step.outputs!
					])
						expect(prompt).toContain(term);
					return { model, costUsd: 0, data: {} };
				}
			},
			step,
			undefined,
			example
		);
		await call({ prompt: 'Select current parts', facts });
		expect(fields).toHaveBeenCalledWith(step.outputs, expect.any(String), example, facts);
	} finally {
		fields.mockRestore();
	}
});

import { afterEach, expect, it } from 'vitest';
import type {
	FactoryPlannedPart,
	FactoryPlanModelCaller
} from '../src/commands/development-tooling/factory-command/factoryPlan.types';
import {
	partContractReply,
	runFactoryPlan
} from '../src/commands/development-tooling/factory-command/factoryPlanRunner';
import { isRetryableSchemaError } from '../src/commands/development-tooling/factory-command/factoryPlanNormalize';
import { synthesizeFactoryParts } from '../src/commands/development-tooling/factory-command/factoryPlanSynthesis';
import { createFakeAskNotifier } from '../src/services/planning-collaboration/factory-review-service/commitAndAsk';
import { loadDoorLockFixture } from './support/factories/doorLockFixture';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { approveDoorLockDesign } from './support/factories/factoryPlanRepo';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

function setupRepo(prefix: string) {
	const root = repos.make(prefix);
	const spec = loadDoorLockFixture();
	approveDoorLockDesign(root, spec);
	return { root, spec, parts: synthesizeFactoryParts(spec) };
}

function quirkyPlanCaller(parts: FactoryPlannedPart[]): FactoryPlanModelCaller {
	return async (req) => {
		const part = parts.find((candidate) => req.prompt.includes(candidate.unitId))!;
		const base = partContractReply(part);
		const mutated = {
			...base,
			testRows: base.testRows.map((row, idx) =>
				idx === 0
					? {
							...row,
							lane: 'unit',
							scenario: 'happy_path',
							checkMode: 'tools_inputs_shape',
							expectedError: 'E_SHOULD_BE_STRIPPED',
							fixture: null
						}
					: row
			)
		};
		if (req.schema) {
			const checked = req.schema.safeParse(mutated);
			if (!checked.success) {
				throw Object.assign(
					new Error(`E_MUSE_BAD_OUTPUT: ${checked.error?.issues[0]?.message ?? 'bad'}`),
					{ code: 'E_MUSE_BAD_OUTPUT', retryable: true }
				);
			}
		}
		return { model: req.model, costUsd: 0.001, data: mutated };
	};
}

it('shows allowed enum values in the contract prompt', async () => {
	const { root, parts } = setupRepo('factory-plan-prompt-enums-');
	const prompts: string[] = [];

	await runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		item: 'it1542',
		maxModel: 'muse-ember-1.1',
		notifier: createFakeAskNotifier(),
		modelCaller: async (req) => {
			prompts.push(req.prompt);
			const part = parts.find((candidate) => candidate.unitId === req.unitId)!;
			return { model: req.model, costUsd: 0.001, data: partContractReply(part) };
		}
	});

	expect(prompts.length).toBe(parts.length);
	for (const prompt of prompts) {
		expect(prompt).toContain('flow-replay');
		expect(prompt).toContain('ai-replay');
		expect(prompt).toContain('refused-action');
		expect(prompt).toContain('tools-inputs-shape');
	}
});

it('strips unknown keys on testRow (e.g. expectedError) and maps near-miss enum values on Ember', async () => {
	const { root, parts } = setupRepo('factory-plan-normalize-');

	const receipt = await runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		item: 'it1542',
		maxModel: 'muse-ember-1.1',
		notifier: createFakeAskNotifier(),
		modelCaller: quirkyPlanCaller(parts)
	});

	expect(receipt.model).toBe('muse-ember-1.1');
	expect(receipt.coverage.complete).toBe(true);
	for (const part of receipt.parts) {
		expect(part.judgeRows[0].lane).toBe('call');
		expect(part.judgeRows[0].scenario).toBe('success');
		expect(part.judgeRows[0].checkMode).toBe('tools-inputs-shape');
		expect('expectedError' in part.judgeRows[0]).toBe(false);
	}
});

it('retries Ember up to 2 times on schema failure feeding back exact validation errors, with zero Claude fallback', async () => {
	const { root, parts } = setupRepo('factory-plan-ember-retry-');
	const targetUnit = parts[0].unitId;
	const promptsForTarget: string[] = [];
	const seenModels: string[] = [];

	const receipt = await runFactoryPlan('DoorLock', {
		root,
		skipPngRender: true,
		item: 'it1542',
		maxModel: 'muse-ember-1.1',
		notifier: createFakeAskNotifier(),
		modelCaller: async (req) => {
			seenModels.push(req.model);
			const part = parts.find((candidate) => candidate.unitId === req.unitId)!;
			const base = partContractReply(part);
			if (req.unitId === targetUnit) {
				promptsForTarget.push(req.prompt);
				if (promptsForTarget.length === 1) {
					return {
						model: req.model,
						costUsd: 0.001,
						data: { ...base, testRows: [{ ...base.testRows[0], lane: 'totally-invalid-lane' }] }
					};
				}
				if (promptsForTarget.length === 2) {
					throw Object.assign(new Error('Muse output failed schema check: invalid JSON'), {
						code: 'E_MUSE_BAD_OUTPUT',
						retryable: true
					});
				}
			}
			return { model: req.model, costUsd: 0.001, data: base };
		}
	});

	expect(promptsForTarget).toHaveLength(3);
	expect(promptsForTarget[1]).toContain('testRows.0.lane');
	expect(promptsForTarget[2]).toContain('invalid JSON');
	expect(seenModels.every((m) => m === 'muse-ember-1.1')).toBe(true);
	expect(receipt.coverage.complete).toBe(true);
});

it('stops after 2 Ember retries on persistent schema failure without falling back to Claude when capped', async () => {
	const { root, parts } = setupRepo('factory-plan-ember-retry-exhaust-');
	const targetUnit = parts[0].unitId;
	let targetAttempts = 0;
	const seenModels: string[] = [];

	await expect(
		runFactoryPlan('DoorLock', {
			root,
			skipPngRender: true,
			item: 'it1542',
			maxModel: 'muse-ember-1.1',
			notifier: createFakeAskNotifier(),
			modelCaller: async (req) => {
				seenModels.push(req.model);
				const part = parts.find((candidate) => candidate.unitId === req.unitId)!;
				const base = partContractReply(part);
				if (req.unitId === targetUnit) {
					targetAttempts += 1;
					return {
						model: req.model,
						costUsd: 0.001,
						data: { ...base, testRows: [{ ...base.testRows[0], lane: 'unmappable-lane' }] }
					};
				}
				return { model: req.model, costUsd: 0.001, data: base };
			}
		})
	).rejects.toThrow(/bad-shape/);

	expect(targetAttempts).toBe(3);
	expect(seenModels.every((m) => m === 'muse-ember-1.1')).toBe(true);
});

it('retries a bad answer of any model by its error code, and nothing else', () => {
	const coded = (code: string) => Object.assign(new Error('Invalid response.'), { code });
	expect(isRetryableSchemaError(coded('E_MODEL_OUTPUT'))).toBe(true);
	expect(isRetryableSchemaError(coded('E_MUSE_BAD_OUTPUT'))).toBe(true);
	expect(isRetryableSchemaError('E_MODEL_OUTPUT: Invalid response.')).toBe(true);
	expect(isRetryableSchemaError(coded('E_BUDGET_CAP'))).toBe(false);
	expect(isRetryableSchemaError(new Error('E_MODEL_OUTPUT is only mentioned'))).toBe(false);
	expect(isRetryableSchemaError(null)).toBe(false);
});

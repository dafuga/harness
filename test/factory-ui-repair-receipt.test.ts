import { expect, test } from 'vitest';
import { repairUiCode } from '../src/commands/development-tooling/factory-command/factoryRunUiPrompt';
import { runFactoryRunStep } from '../src/commands/development-tooling/factory-command/factoryRunStep';
import { resolvePlanModelLadder } from '../src/commands/development-tooling/factory-command/factoryPlanContracts';
import { factoryCommandModel } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import type { FactoryStepRun } from '../src/commands/development-tooling/factory-command/factoryRunStep.types';

test('repairUiCode records every internal attempt with status and error', async () => {
	const failed = await repairUiCode(
		'base',
		async (_prompt, attempt) => ({ output: { attempt }, issues: [`err-${attempt}`] }),
		2,
		3
	);
	expect(failed.repairAttempts).toEqual([
		{ attempt: 0, status: 'failed', error: 'UI wiring failed: err-0' },
		{ attempt: 1, status: 'failed', error: 'UI wiring failed: err-1' },
		{ attempt: 2, status: 'failed', error: 'UI wiring failed: err-2' }
	]);

	const recovered = await repairUiCode(
		'base',
		async (_prompt, attempt) => ({ output: { attempt }, issues: attempt === 0 ? ['missing-field'] : [] }),
		2
	);
	expect(recovered.repairAttempts).toEqual([
		{ attempt: 0, status: 'failed', error: 'UI wiring failed: missing-field' },
		{ attempt: 1, status: 'passed' }
	]);
});

test('runFactoryRunStep records internal code-part repairs in rungHistory and attempts, then falls back to gemini-4-hydrogen', async () => {
	const modelsCalled: string[] = [];
	let activeModel = 'muse-ember-1.1';
	const run: FactoryStepRun = {
		loaded: {
			fn: async () => {
				modelsCalled.push(activeModel);
				run.deps.tally.modelCalls += 1;
				if (activeModel === 'muse-ember-1.1') {
					throw Object.assign(new Error('UI wiring failed: err-2'), {
						code: 'E_CHECK_FAILED',
						repairAttempts: [
							{ attempt: 0, status: 'failed', error: 'UI wiring failed: err-0' },
							{ attempt: 1, status: 'failed', error: 'UI wiring failed: err-1' },
							{ attempt: 2, status: 'failed', error: 'UI wiring failed: err-2' }
						]
					});
				}
				return { 'ui-part-code': '{"files":[]}' };
			},
			actions: {}
		} as unknown as FactoryStepRun['loaded'],
		input: {},
		sleep: async () => {},
		deps: {
			factoryName: 'UIBuildFactory',
			step: { id: 'code-part', kind: 'ai', inputs: [], outputs: ['ui-part-code'] } as FactoryStepRun['deps']['step'],
			tally: { costUsd: 0, modelCalls: 0, tokenCalls: [] },
			modelLadder: [{ model: 'muse-ember-1.1', effort: 'medium' }],
			maxModel: 'gemini-4-hydrogen',
			geminiQuotaCheck: async () => ({ allowed: true }),
			paidModelForRung: (rung: { model: string }) => {
				activeModel = rung.model;
				return undefined;
			}
		} as unknown as FactoryStepRun['deps']
	};
	const res = await runFactoryRunStep(run);
	expect(res.receipt.status).toBe('passed');
	expect(modelsCalled).toEqual(['muse-ember-1.1', 'gemini-4-hydrogen']);
	expect(res.receipt.rungHistory?.filter((r) => r.model === 'muse-ember-1.1')).toHaveLength(3);
	expect(res.receipt.rungHistory?.map((r) => r.error)).toEqual([
		'UI wiring failed: err-0',
		'UI wiring failed: err-1',
		'UI wiring failed: err-2',
		undefined
	]);
	expect(res.receipt.fallback?.triggered).toBe(true);
	expect(res.receipt.fallback?.toModel).toBe('gemini-4-hydrogen');
	expect(res.receipt.fallback?.reason).toBe('ember-repairs-exhausted');
	expect(res.receipt.fallback?.priorAttempts).toBe(3);
});

test('CLI --model muse-ember-1.1 --max-model gemini-4-hydrogen resolves strictly Ember then automatic Hydrogen fallback (never Codex/Claude)', async () => {
	const cliModel = factoryCommandModel({ model: 'muse-ember-1.1' });
	expect(cliModel).toBe('muse-ember-1.1:medium');
	const ladder = resolvePlanModelLadder({ model: cliModel, maxModel: 'gemini-4-hydrogen', env: {} });
	expect(ladder).toEqual([{ model: 'muse-ember-1.1', effort: 'medium' }]);
	const modelsCalled: string[] = [];
	let activeModel = 'muse-ember-1.1';
	const run: FactoryStepRun = {
		loaded: {
			fn: async () => {
				modelsCalled.push(activeModel);
				run.deps.tally.modelCalls += 1;
				if (activeModel === 'muse-ember-1.1') {
					throw Object.assign(new Error('UI wiring failed: err'), { code: 'E_CHECK_FAILED' });
				}
				return { 'ui-part-code': '{"files":[]}' };
			},
			actions: {}
		} as unknown as FactoryStepRun['loaded'],
		input: {},
		sleep: async () => {},
		deps: {
			factoryName: 'UIBuildFactory',
			step: { id: 'code-part', kind: 'ai', inputs: [], outputs: ['ui-part-code'] } as FactoryStepRun['deps']['step'],
			tally: { costUsd: 0, modelCalls: 0, tokenCalls: [] },
			modelLadder: ladder,
			pinnedModel: cliModel,
			maxModel: 'gemini-4-hydrogen',
			geminiQuotaCheck: async () => ({ allowed: true }),
			paidModelForRung: (rung: { model: string }) => {
				activeModel = rung.model;
				return undefined;
			}
		} as unknown as FactoryStepRun['deps']
	};
	const res = await runFactoryRunStep(run);
	expect(res.receipt.status).toBe('passed');
	expect(modelsCalled).toEqual(['muse-ember-1.1', 'gemini-4-hydrogen']);
	expect(res.receipt.fallback?.triggered).toBe(true);
	expect(res.receipt.fallback?.toModel).toBe('gemini-4-hydrogen');
});

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { writeRelayFactory } from './support/factories/factoryRunFixture';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

const INPUTS = { goal: 'Ship the note', trackerItem: 'it-42' };

function setupLadderRelay(prefix: string) {
	const root = repos.make(prefix);
	writeRelayFactory(root);
	const planPath = join(root, 'designs', 'factories', 'Relay', 'factory.json');
	const spec = JSON.parse(readFileSync(planPath, 'utf8'));
	const draft = spec.steps.find((s: { id: string }) => s.id === 'draft');
	draft.ai = {
		model: 'muse-ember-1.1',
		effort: 'medium',
		modelLadder: [
			{ model: 'muse-ember-1.1', effort: 'medium', maxBudgetUsd: 0.05 },
			{ model: 'claude-haiku-5-5', effort: 'max', maxBudgetUsd: 0.2 },
			{ model: 'claude-sonnet-5-5', effort: 'medium', maxBudgetUsd: 0.5 }
		],
		spendCap: { perRunUsd: 0.5 }
	};
	writeFileSync(planPath, JSON.stringify(spec, null, '\t'));
	return root;
}

it('climbs the AI model ladder in mock mode with ladderFixture (0 paid calls) and records passing rung', async () => {
	const root = setupLadderRelay('factory-run-ladder-mock-');
	const modelCaller = vi.fn();
	const receipt = await runFactory('Relay', {
		root,
		flow: 'main',
		outDir: 'out',
		mock: true,
		inputs: INPUTS,
		env: {},
		modelCaller,
		ladderFixture: {
			draft: {
				'muse-ember-1.1': { error: 'self-check failed on ember', errorCode: 'E_CHECK_FAILED' },
				'claude-haiku-5-5:max': { data: { draft: 'haiku-fixed draft' } }
			}
		},
		sleep: async () => undefined
	});

	expect(receipt.status).toBe('passed');
	expect(receipt.paidCalls).toBe(0);
	expect(receipt.costUsd).toBe(0);
	expect(modelCaller).not.toHaveBeenCalled();
	const draftReceipt = receipt.steps.find((s) => s.stepId === 'draft');
	expect(draftReceipt).toMatchObject({
		status: 'passed',
		passedRung: { model: 'claude-haiku-5-5', effort: 'max' },
		passedRungIndex: 1
	});
	expect(draftReceipt?.rungHistory).toEqual([
		expect.objectContaining({ rungIndex: 0, model: 'muse-ember-1.1', status: 'failed' }),
		expect.objectContaining({ rungIndex: 1, model: 'claude-haiku-5-5', status: 'passed' })
	]);
});

it('climbs the AI model ladder in live mode from Ember to Haiku max on failed check', async () => {
	const root = setupLadderRelay('factory-run-ladder-live-');
	const called: Array<{ model: string; effort: string; maxBudgetUsd: number }> = [];
	const modelCaller = vi.fn(
		async (req: { model: string; effort: string; maxBudgetUsd: number }) => {
			called.push({ model: req.model, effort: req.effort, maxBudgetUsd: req.maxBudgetUsd });
			if (req.model === 'muse-ember-1.1') {
				throw Object.assign(new Error('judge failed'), { code: 'E_CHECK_FAILED' });
			}
			return { model: req.model, costUsd: 0.04, data: { draft: 'haiku live draft' } };
		}
	);
	const outsideAdapter = vi.fn(async () => ({ commit: 'abc123' }));

	const receipt = await runFactory('Relay', {
		root,
		flow: 'main',
		outDir: 'out',
		inputs: INPUTS,
		env: {},
		modelCaller,
		outsideAdapter,
		sleep: async () => undefined
	});

	expect(receipt.status).toBe('passed');
	expect(called).toEqual([
		{ model: 'muse-ember-1.1', effort: 'medium', maxBudgetUsd: 0.05 },
		{ model: 'claude-haiku-5-5', effort: 'max', maxBudgetUsd: 0.2 }
	]);
	const draftReceipt = receipt.steps.find((s) => s.stepId === 'draft');
	expect(draftReceipt).toMatchObject({
		status: 'passed',
		passedRung: { model: 'claude-haiku-5-5', effort: 'max' },
		passedRungIndex: 1
	});
});

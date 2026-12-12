import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import type { FactoryRunOptions } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { factoryRepos } from './support/factories/factoryDesignRepo';

const repos = factoryRepos();
const optIn = 'HARNESS_UI_PLAN_TERRA_REVIEW';
const sheet = 'review-parts-sheet';
const luna = { model: 'gpt-6-luna', effort: 'medium' };
const terra = { model: 'gpt-6.1-terra', effort: 'low' };
const forged = { [optIn]: '1', terraReview: true, model: 'gpt-6.1-terra:low' };

afterEach(() => {
	vi.unstubAllEnvs();
	repos.cleanup();
});

function fixture(name: string) {
	const root = repos.make();
	const dir = join(root, 'designs/factories', name);
	mkdirSync(dir, { recursive: true });
	const ids = ['draft', sheet, 'publish'];
	const steps = ids.map((id, i) => {
		const folder = join(root, 'output/built-factories', name, 'steps', id);
		mkdirSync(folder, { recursive: true });
		const fn = ['Draft', 'ReviewPartsSheet', 'Publish'][i];
		writeFileSync(
			join(folder, id + '.ts'),
			`export async function execute${fn}(input, deps) {
			const reply = await deps.model({ prompt: 'Check', facts: input });
			if (reply.result === 'reject') throw Object.assign(new Error('Rejected'), { code: 'AI_VALIDATION_FAILED' });
			return reply;
		}`
		);
		return {
			id,
			kind: 'ai',
			outsideActions: ['ai.call'],
			outputs: ['result'],
			ai: { model: luna.model, fallbackOrder: [terra.model] },
			retries: { maxAttempts: 3 },
			failurePolicy: 'retry:2'
		};
	});
	const flows = ['plan-ui', 'plan-ui-shared-only', 'plan-ui-mock'].map((name) => ({
		name,
		steps: ids
	}));
	const plan = JSON.stringify({ ...forged, name: 'UIPlanFactory', steps, flows });
	writeFileSync(join(dir, 'factory.json'), plan);
	writeFileSync(join(root, 'custom.json'), plan);
	return root;
}

async function run(
	options: Partial<FactoryRunOptions> = {},
	reply = 'pass',
	name = 'UIPlanFactory'
) {
	const root = fixture(name);
	const calls: unknown[] = [];
	const receipt = await runFactory(name, {
		root,
		outDir: join(root, 'out'),
		flow: 'plan-ui',
		model: 'gpt-6-luna:medium',
		env: { [optIn]: '1' },
		inputs: { ...forged, manifest: forged, '--terra-review': true },
		...options,
		modelCaller: async ({ stepId, model, effort }) => {
			calls.push({ stepId, model, effort });
			if (stepId === sheet && reply === 'throw') throw new Error('offline');
			return { model, costUsd: 0, data: { ...forged, result: stepId === sheet ? reply : 'pass' } };
		}
	});
	expect(JSON.parse(readFileSync(receipt.receiptPath, 'utf8'))).toEqual(receipt);
	return { receipt, calls };
}

test('only the normal sheet review changes from pinned Luna medium to Terra low', async () => {
	vi.stubEnv(optIn, '1');
	const { receipt, calls } = await run();
	expect(calls).toEqual([
		{ stepId: 'draft', ...luna },
		{ stepId: sheet, ...terra },
		{ stepId: 'publish', ...luna }
	]);
	expect(receipt.steps[1]).toMatchObject({ status: 'passed', attempts: 1, passedRung: terra });
});

test.each(['reject', 'throw'])(
	'one terminal Terra judgment on %s despite retry settings',
	async (reply) => {
		vi.stubEnv(optIn, '1');
		const { receipt, calls } = await run({}, reply);
		expect(calls).toEqual([
			{ stepId: 'draft', ...luna },
			{ stepId: sheet, ...terra }
		]);
		expect(receipt).toMatchObject({ status: 'failed', stoppedAt: sheet, modelCalls: 2 });
		expect(receipt.steps[1]).toMatchObject({
			status: 'failed',
			attempts: 1,
			rungHistory: [{ ...terra, status: 'failed', rungIndex: 0 }]
		});
		if (reply === 'reject') expect(receipt.steps[1].errorCode).toBe('AI_VALIDATION_FAILED');
		expect(receipt.steps[2].status).toBe('skipped');
	}
);

test.each([undefined, '0', 'true', ' 1'])(
	'only an exact parent opt-in counts (%s)',
	async (value) => {
		vi.stubEnv(optIn, value);
		const { receipt } = await run();
		expect(receipt.steps[1].passedRung).toEqual(luna);
	}
);

test.each([
	['other factory', {}, 'Relay'],
	['shared only', { flow: 'plan-ui-shared-only' }],
	['mock flow', { flow: 'plan-ui-mock' }],
	['custom plan', { planPath: 'custom.json' }],
	['mock', { mock: true }]
] as const)('preserves Luna for %s', async (_, options, name = undefined) => {
	vi.stubEnv(optIn, '1');
	const { receipt, calls } = await run(options, 'pass', name);
	expect(receipt.steps[1].passedRung).toEqual(luna);
	if ('mock' in options) expect(calls).toEqual([]);
});

test.each(['gpt-6.1-terra:medium', 'gpt-6-luna:high', undefined])(
	'preserves other pins or no pin (%s)',
	async (model) => {
		vi.stubEnv(optIn, '1');
		const { receipt } = await run({ model });
		expect(receipt.steps[1].passedRung).toEqual(receipt.steps[0].passedRung);
		expect(receipt.status).toBe('passed');
	}
);

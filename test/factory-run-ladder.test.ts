import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { MuseMetaAdapter } from '../packages/factory-runtime/src';
import {
	liveModelCaller,
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { factoryRepos } from './support/factories/factoryDesignRepo';
import { setupLadderRelay } from './support/factories/factoryRunFixture';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

const INPUTS = { goal: 'Ship the note', trackerItem: 'it-42' };

const relayOptions = {
	flow: 'main',
	outDir: 'out',
	inputs: INPUTS,
	env: {},
	sleep: async () => undefined
};

it('climbs the AI model ladder in mock mode with ladderFixture (0 paid calls) and records passing rung', async () => {
	const root = setupLadderRelay(repos.make('factory-run-ladder-mock-'));
	const modelCaller = vi.fn();
	const receipt = await runFactory('Relay', {
		root,
		...relayOptions,
		mock: true,
		modelCaller,
		ladderFixture: {
			draft: {
				'muse-ember-1.1': { error: 'self-check failed on ember', errorCode: 'E_CHECK_FAILED' },
				'claude-haiku-5-5:max': { data: { draft: 'haiku-fixed draft' } }
			}
		}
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
	const root = setupLadderRelay(repos.make('factory-run-ladder-live-'));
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
		...relayOptions,
		modelCaller,
		outsideAdapter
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

it('forwards systemPrompt, outputMode, maxTokens, and design-step temperature=0.2 through liveModelCaller', async () => {
	const root = repos.make('factory-run-muse-design-');
	const keyFilePath = join(root, 'meta-api-key');
	writeFileSync(keyFilePath, 'test-key\n', { mode: 0o600 });
	let capturedBody: Record<string, unknown> | undefined;
	const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
		capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
		return new Response(
			JSON.stringify({
				model: 'muse-ember-1.1',
				choices: [{ message: { content: '<html><body>Design</body></html>' } }],
				usage: { prompt_tokens: 100, completion_tokens: 50 }
			}),
			{ status: 200, headers: { 'Content-Type': 'application/json' } }
		);
	});
	const adapter = new MuseMetaAdapter({
		keyFilePath,
		fetchImpl: fetchImpl as unknown as typeof globalThis.fetch,
		env: {}
	});
	const caller = liveModelCaller(root, adapter);
	const res = await caller({
		stepId: 'draw-page-design',
		model: 'muse-ember-1.1',
		effort: 'medium',
		systemPrompt: 'System instructions',
		prompt: 'User design prompt',
		schema: z.string(),
		maxBudgetUsd: 0.2,
		outputMode: 'text'
	});
	expect(res.data).toBe('<html><body>Design</body></html>');
	expect(capturedBody).toEqual({
		model: 'muse-ember-1.1',
		messages: [
			{ role: 'system', content: 'System instructions' },
			{ role: 'user', content: 'User design prompt' }
		],
		max_tokens: 131072,
		temperature: 0.2
	});
});

it('defaults temperature=0.2 on redraw steps and validates outputMode=text as string in paidStepModel', async () => {
	const root = repos.make('factory-run-muse-redraw-');
	const keyFilePath = join(root, 'meta-api-key');
	writeFileSync(keyFilePath, 'test-key\n', { mode: 0o600 });
	let capturedBody: Record<string, unknown> | undefined;
	const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
		capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
		return new Response(
			JSON.stringify({
				model: 'muse-ember-1.1',
				choices: [{ message: { content: '<!doctype html><html><body>Redrawn</body></html>' } }],
				usage: { prompt_tokens: 80, completion_tokens: 40 }
			}),
			{ status: 200, headers: { 'Content-Type': 'application/json' } }
		);
	});
	const adapter = new MuseMetaAdapter({
		keyFilePath,
		fetchImpl: fetchImpl as unknown as typeof globalThis.fetch,
		env: {}
	});
	const spec = { name: 'UIDesignFactory', budget: { maxRunUsd: 2 }, steps: [] };
	const step = {
		id: 'redraw-problem-layouts',
		outputs: ['revised-html'],
		ai: { model: 'muse-ember-1.1', effort: 'medium' as const }
	};
	const model = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			caller: liveModelCaller(root, adapter),
			tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] }
		},
		step
	);
	const html = await model({
		systemPrompt: 'Return raw HTML only.',
		prompt: 'Fix the clipped dialog.',
		facts: { artboard: 'phone' },
		outputMode: 'text'
	});
	expect(html).toBe('<!doctype html><html><body>Redrawn</body></html>');
	expect(capturedBody).toMatchObject({
		model: 'muse-ember-1.1',
		max_tokens: 131072,
		temperature: 0.2
	});
	expect(capturedBody?.response_format).toBeUndefined();
});
it('requires populated planner inventories and preserves additional fields', async () => {
	const spec = { name: 'PlanFactory', steps: [] };
	const key = 'element-inventory';
	const data = { [key]: { artboards: [{ name: 'Inbox', elements: [{ label: 'Review' }] }] } };
	const inventory = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] },
			caller: async ({ schema, model }) => {
				const invalid = ['text only', {}, { artboards: [] }, { artboards: [{ name: 7 }] }];
				for (const value of invalid) expect(schema.safeParse({ [key]: value }).success).toBe(false);
				return { model, costUsd: 0, data: schema.parse(data) };
			}
		},
		{ id: 'infer-data', outputs: [key] },
		{ model: 'claude-haiku-5-5', effort: 'max' },
		{ [key]: { artboards: [{ name: 'Login' }] } }
	);
	await expect(inventory({ prompt: 'Inventory', facts: {} })).resolves.toEqual(data);
	const ui = { name: 'UIPlanFactory', steps: [] };
	const label = 'infer-data output: non-visual data and behaviour needs';
	const png = 'iVBORw0KGgo' + 'A'.repeat(410980);
	const facts = {
		'DOM element inventory': [{ selector: 'button.review' }],
		'artboard captures': [{ png }],
		'step-receipts': [{ png }]
	};
	const infer = paidStepModel(
		{
			spec: ui,
			ledger: runLedger(ui),
			tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] },
			caller: async ({ model, prompt, schema }) => {
				expect.soft(prompt.length).toBeLessThan(2000);
				expect(prompt).toContain('button.review');
				const json = z.toJSONSchema(schema, { io: 'input' });
				expect(Object.keys(json.properties ?? {})).toEqual(['field0', 'field1']);
				expect(prompt).toContain(label);
				return { model, costUsd: 0, data: { field0: 'Review', field1: 'Keep' } };
			}
		},
		{ id: 'infer-data', outputs: [label, 'field0'] },
		{ model: 'claude-haiku-5-5', effort: 'max' },
		{ [label]: 'Example', field0: 'Example' }
	);
	expect(await infer({ prompt: 'Infer from inventory only', facts })).toEqual({
		[label]: 'Review',
		field0: 'Keep'
	});
	expect(facts['artboard captures'][0].png).toBe(png);
});

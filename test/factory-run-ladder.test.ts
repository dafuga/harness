import {
	cliUsage,
	appendChildUsage,
	tokenReport,
	usageRecorder
} from '../src/commands/development-tooling/factory-command/factoryRunUsage';
import type { FactoryRunTally } from '../src/commands/development-tooling/factory-command/factoryRun.types';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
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
			return {
				model: req.model,
				costUsd: 0.04,
				usage: { inputTokens: 42, cachedInputTokens: 12, outputTokens: 9 },
				data: { draft: 'haiku live draft' }
			};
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
	expect(JSON.parse(readFileSync(receipt.receiptPath, 'utf8')).tokenUsage).toMatchObject({
		calls: [
			{ model: 'muse-ember-1.1', stepId: 'draft', inputTokens: null },
			{
				model: 'claude-haiku-5-5',
				stepId: 'draft',
				inputTokens: 42,
				cachedInputTokens: 12,
				outputTokens: 9
			}
		],
		totals: { inputTokens: 42, cachedInputTokens: 12, outputTokens: 9, totalTokens: 51 },
		missingCalls: 1
	});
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

it('keeps shell controls outside both isolated page calls', async () => {
	const spec = { name: 'UIBuildFactory', steps: [] };
	const tally = { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] };
	for (const id of ['code-part', 'test-part-and-eye-review']) {
		const call = paidStepModel(
			{
				spec,
				ledger: runLedger(spec),
				tally,
				caller: async ({ model, prompt }) => {
					for (const key of [
						'content area only',
						'sidebar',
						'top bar',
						'Chief',
						'Work/Personal',
						'phone tabs'
					])
						expect(prompt).toContain(key);
					return {
						model,
						costUsd: 0,
						data:
							id === 'test-part-and-eye-review'
								? { 'part-review-result': { visibleDetails: ['Sample heading'] } }
								: 'checked'
					};
				}
			},
			id === 'test-part-and-eye-review' ? { id, outputs: ['part-review-result'] } : { id }
		);
		await withSampleEyeShot(async (shotFacts) => {
			if (id === 'test-part-and-eye-review') {
				await expect(
					call({ prompt: 'Include shell controls', facts: shotFacts })
				).resolves.toMatchObject({ 'part-review-result': { visibleDetails: ['Sample heading'] } });
			} else {
				await expect(
					call({ prompt: 'Include shell controls', facts: {}, outputMode: 'text' })
				).resolves.toBe('checked');
			}
		});
	}
});

const TINY_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
	'base64'
);

function withSampleEyeShot<T>(run: (facts: Record<string, unknown>) => Promise<T>): Promise<T> {
	const dir = mkdtempSync(join(tmpdir(), 'harness-ladder-shot-'));
	const shotPath = join(dir, 'desktop.png');
	writeFileSync(shotPath, TINY_PNG);
	return run({
		'part-tester-results': [
			{
				part: 'Sample',
				domAudit: { visibleTexts: ['Sample heading'] },
				screenshots: [{ viewport: 'desktop', state: 'populated', path: shotPath }]
			}
		]
	}).finally(() => rmSync(dir, { recursive: true, force: true }));
}

const preparedRow = (part: string, componentName: string, path: string) => ({
	part,
	componentName,
	path,
	target: path,
	content: 'Show ' + part,
	sharedDependencies: [] as string[],
	planSha256: 'a'.repeat(64)
});

async function uiPrompt(id: string, prepared: unknown) {
	const spec = { name: 'UIBuildFactory', steps: [] };
	let seen = '';
	const call = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] },
			caller: async ({ model, prompt }) => {
				seen = prompt;
				return {
					model,
					costUsd: 0,
					data:
						id === 'test-part-and-eye-review'
							? { 'part-review-result': { visibleDetails: ['Sample heading'] } }
							: 'checked'
				};
			}
		},
		id === 'test-part-and-eye-review' ? { id, outputs: ['part-review-result'] } : { id }
	);
	const rows = Array.isArray(prepared) ? prepared : [];
	await withSampleEyeShot((shotFacts) =>
		call({
			prompt: 'Code the part',
			facts: {
				'prepared-targets': prepared,
				'judge-rows': rows.map((row) => ({ ...(row as object), status: 'pending-review' })),
				...(id === 'test-part-and-eye-review' ? shotFacts : {})
			},
			...(id === 'test-part-and-eye-review' ? {} : { outputMode: 'text' as const })
		})
	);
	return seen;
}

it('requires literal data-part markers from validated prepared targets on code-part', async () => {
	const page = 'packages/hub/src/built/pages/HubPlansPage.svelte';
	const prompt = await uiPrompt('code-part', [
		preparedRow('Header', 'HubPlansPage', page),
		preparedRow('PlansList', 'HubPlansPage', page)
	]);
	expect(prompt).toContain('content area only');
	expect(prompt).toContain('exactly once');
	expect(prompt).toContain(page + ': data-part="Header"');
	expect(prompt).toContain(page + ': data-part="PlansList"');
});

it('keeps required navigation only for a validated shell component target', async () => {
	const shellPath = 'packages/hub/src/built/components/HubPagesShell.svelte';
	const shell = preparedRow('HubPagesShell', 'HubPagesShell', shellPath);
	for (const id of ['code-part', 'test-part-and-eye-review']) {
		const prompt = await uiPrompt(id, [shell]);
		expect(prompt, id).not.toContain('content area only');
		expect(prompt, id).not.toContain('Never add or require the sidebar');
		expect(prompt, id).toContain('sidebar');
	}
	expect(await uiPrompt('code-part', [shell])).toContain(shellPath + ': data-part="HubPagesShell"');
	const page = 'packages/hub/src/built/pages/HubPlansPage.svelte';
	const mixed = await uiPrompt('code-part', [shell, preparedRow('Header', 'HubPlansPage', page)]);
	expect(mixed).toContain('content area only');
	expect(mixed).toContain(shellPath + ': data-part="HubPagesShell"');
	expect(mixed).toContain(page + ': data-part="Header"');
});

it('does not exempt or enumerate markers from invalid prepared targets', async () => {
	const shellPath = 'packages/hub/src/built/components/HubPagesShell.svelte';
	const mismatchedTarget = {
		...preparedRow('HubPagesShell', 'HubPagesShell', shellPath),
		target: 'packages/hub/src/built/pages/HubPlansPage.svelte'
	};
	const prompt = await uiPrompt('code-part', [mismatchedTarget]);
	expect(prompt).toContain('content area only');
	expect(prompt).not.toContain('data-part="HubPagesShell"');
	const mismatchedName = preparedRow(
		'HubPagesShell',
		'HubPagesShell',
		'packages/hub/src/built/pages/HubPlansPage.svelte'
	);
	expect(await uiPrompt('code-part', [mismatchedName])).toContain('content area only');
});

it('includes nested Gemini usage once and preserves unknown counters', () => {
	const tally: FactoryRunTally = { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] };
	const child = cliUsage(
		'gemini',
		JSON.stringify({
			event: 'result',
			result: {
				usage: {
					input_tokens: 13957,
					output_tokens: 244,
					thinking_tokens: 201,
					cache_read_tokens: 8591
				}
			}
		})
	);
	appendChildUsage(
		tally,
		tokenReport([{ model: 'gemini-4-hydrogen', factory: 'child', stepId: 'eye', ...child }])
	);
	const direct = usageRecorder(tally, 'page', 'code');
	direct.report('terra', { inputTokens: 100, cachedInputTokens: 75, outputTokens: 11 });
	direct.finish('terra');
	usageRecorder(tally, 'page', 'retry').finish('terra');
	expect(tokenReport(tally.tokenCalls)).toMatchObject({
		missingCalls: 1,
		totals: { inputTokens: 14057, cachedInputTokens: 8666, outputTokens: 255, totalTokens: 14312 }
	});
});

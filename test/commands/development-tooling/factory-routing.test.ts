import type { FactoryRunModelCaller } from '../../../src/commands/development-tooling/factory-command/factoryRun.types';
import { z } from 'zod';
import {
	stepFields,
	modelShape,
	shapeHint,
	readRunSpec
} from '../../../src/commands/development-tooling/factory-command/factoryRunLoad';
import { Command } from 'commander';
import { afterEach, expect, test, vi } from 'vitest';
import { BuildCommand } from '../../../src/commands/development-tooling/BuildCommand';
import { DesignCommand } from '../../../src/commands/planning-collaboration/DesignCommand';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';

vi.mock('../../../src/commands/development-tooling/factory-command/uiBuildReceipt', () => ({
	recordBuild: () => ({ status: 'passed' })
}));
vi.mock('../../../src/commands/development-tooling/factory-command/factoryRunRunner', () => ({
	runFactory: vi.fn(async () => ({ status: 'passed' }))
}));

afterEach(() => {
	vi.restoreAllMocks();
	vi.clearAllMocks();
	vi.unstubAllEnvs();
});

function cli() {
	const program = new Command().exitOverride().configureOutput({ writeErr: () => {} });
	const build = new BuildCommand();
	build.register(program);
	build.registerPlan(program);
	new DesignCommand().register(program);
	return program;
}

for (const [verb, factory] of Object.entries({
	design: 'UIDesignFactory',
	plan: 'UIPlanFactory',
	build: 'UIBuildFactory'
})) {
	test.each(['ui', 'page', 'component', 'feature'])(
		'%s via ' + verb + ' uses the built factory even with retired environment overrides',
		async (kind) => {
			vi.stubEnv('HARNESS_LEGACY_COMMANDS', '1');
			vi.stubEnv('HARNESS_BUILD_MOCK', '1');
			vi.spyOn(console, 'log').mockImplementation(() => {});
			await cli().parseAsync([verb, kind, 'Demo', '--mock', '--budget-usd', '1'], { from: 'user' });
			expect(runFactory).toHaveBeenCalledExactlyOnceWith(
				factory,
				expect.objectContaining({
					mock: true,
					budgetUsd: 1,
					inputs: expect.objectContaining({ name: 'Demo' })
				})
			);
		}
	);
}

test.each([
	['--design', 'UIDesignFactory'],
	['--plan', 'UIPlanFactory']
])('build component %s dispatches the requested line', async (flag, factory) => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	await cli().parseAsync(['build', 'component', 'Fixture', flag, '--mock'], { from: 'user' });
	expect(runFactory).toHaveBeenCalledExactlyOnceWith(
		factory,
		expect.objectContaining({ mock: true })
	);
});

test.each(['plan', 'design', 'build'])(
	'%s defaults to the subscription model and rejects paid provider overrides before dispatch',
	async (verb) => {
		vi.stubEnv('HARNESS_BUILD_MOCK', '0');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		await cli().parseAsync([verb, 'ui', 'Fixture'], { from: 'user' });
		expect(runFactory).toHaveBeenCalledExactlyOnceWith(
			expect.any(String),
			expect.objectContaining({
				mock: false,
				model: 'gpt-6-luna:medium',
				uiProjectRoot: process.cwd()
			})
		);
		await cli().parseAsync([verb, 'ui', 'Fixture', '--model', 'claude-haiku-5-5'], {
			from: 'user'
		});
		expect(runFactory).toHaveBeenLastCalledWith(
			expect.any(String),
			expect.objectContaining({ mock: false, model: 'claude-haiku-5-5:medium' })
		);
		await expect(
			cli().parseAsync([verb, 'ui', 'Fixture', '--model', 'anthropic:claude-haiku-5-5'], {
				from: 'user'
			})
		).rejects.toThrow(/Claude Code/);
		expect(runFactory).toHaveBeenCalledTimes(2);
	}
);

test('the installed CLI resolves bundled factory definitions and steps outside the caller project', async () => {
	const { builtinFactoryRoot } =
		await import('../../../src/commands/development-tooling/factory-command/factoryRunLoad');
	const { readFileSync, existsSync } = await import('node:fs');
	const { join } = await import('node:path');
	const { pathToFileURL } = await import('node:url');
	const root = process.cwd();
	expect(builtinFactoryRoot(pathToFileURL(join(root, 'dist', 'index.js')).href)).toBe(root);
	expect(builtinFactoryRoot()).toBe(root);
	const files = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).files;
	const ui = ['UIDesignFactory', 'UIPlanFactory', 'UIBuildFactory'];
	const core = ['DesignFactory', 'TestFactory', 'FactoryPlanFactory', 'FactoryBuildFactory'];
	for (const factory of [...ui, ...core]) {
		const spec = 'designs/factories/' + factory + '/factory.json';
		expect(files).toContain(spec);
		if (factory === 'FactoryPlanFactory' || factory === 'FactoryBuildFactory') continue;
		const dir = 'output/built-factories/' + factory + '/steps';
		expect(files).toContain(dir);
		for (const step of JSON.parse(readFileSync(join(root, spec), 'utf8')).steps) {
			for (const file of [step.id + '.ts', 'samples.json', 'judge-rows.json'])
				expect(existsSync(join(root, dir, step.id, file))).toBe(true);
		}
	}
});

const selected = 'selected DOM elements per main section and shared component';
const crops = 'union bounding box crops';
const labels = [selected, crops];
const cropFacts = {
	'plan-sections output': [{ id: 'needs-you', title: 'Needs you', content: 'Requests' }],
	'plan-shared output': [{ name: 'WorkSwitch' }],
	'artboard captures': [
		{ id: 'hub-tablet', width: 900, height: 1100 },
		{ id: 'hub-phone', width: 390, height: 844 }
	]
};
const chosen = { artboardId: 'hub-tablet', selector: '#inbox-requests' };
const rectangle = { artboardId: 'hub-tablet', x: 54, y: 80, width: 200, height: 64 };
const selection = { 'needs-you': chosen, WorkSwitch: { ...chosen, selector: '.work-switch' } };
const boxes = { 'needs-you': rectangle, WorkSwitch: { ...rectangle, y: 12 } };
const response = { [selected]: selection, [crops]: boxes };

const factory = readRunSpec(process.cwd(), 'UIPlanFactory');
const planStep = (id: string) => factory.steps.find((s) => s.id === id)!;
async function cropFields(facts: Record<string, unknown> = cropFacts) {
	const step = planStep('select-and-crop');
	const sample = {
		[selected]: { hero: { selector: 'section.hero' } },
		[crops]: { hero: rectangle }
	};
	const example = modelShape('UIPlanFactory', step, sample);
	expect(shapeHint(example)).not.toContain('hero');
	return stepFields(labels, 'gpt-6-luna', example, facts);
}

test('live crop maps follow this plan and survive the subscription JSON schema', async () => {
	const { schema, restore } = await cropFields();
	expect(restore(schema.parse(response))).toEqual(response);
	const spec = JSON.stringify(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }));
	expect(spec).not.toContain('hero');
	expect(spec).toContain('needs-you');
	expect(spec).toContain('WorkSwitch');
});

test('rejects missing, stale or mismatched selections and invalid artboard rectangles', async () => {
	const { schema } = await cropFields();
	for (const box of [
		{ ...rectangle, artboardId: 'hub-phone' },
		{ ...rectangle, artboardId: 'unknown' },
		{ ...rectangle, x: -1 },
		{ ...rectangle, y: 1.5 },
		{ ...rectangle, width: 0 },
		{ ...rectangle, x: 890 },
		{ ...rectangle, x: 0, y: 0, width: 900, height: 1100 }
	])
		expect(schema.safeParse({ ...response, [crops]: { ...boxes, 'needs-you': box } }).success).toBe(
			false
		);
	for (const invalid of [
		{ ...response, [selected]: { ...selection, hero: chosen } },
		{ ...response, [crops]: { 'needs-you': rectangle } },
		{ ...response, [selected]: { ...selection, WorkSwitch: { ...chosen, selector: ' ' } } }
	])
		expect(schema.safeParse(invalid).success).toBe(false);
	await expect(
		cropFields({ ...cropFacts, 'plan-shared output': [{ name: 'NEEDS-YOU' }] })
	).rejects.toThrow(/duplicate/i);
});

test.each([false, true])('pins Hydrogen for UI planning (shared only %s)', async (shared) => {
	vi.stubEnv('HARNESS_BUILD_MOCK', '0');
	vi.spyOn(console, 'log').mockImplementation(() => {});
	const model = 'gemini-4-hydrogen:medium';
	const args = ['plan', 'ui', 'Plans', '--model', model];
	if (shared) args.push('--shared-only');
	await cli().parseAsync(args, { from: 'user' });
	expect(runFactory).toHaveBeenCalledExactlyOnceWith(
		'UIPlanFactory',
		expect.objectContaining({ model, flow: shared ? 'plan-ui-shared-only' : 'plan-ui' })
	);
	await expect(
		cli().parseAsync([...args, '--model', 'gemini-4-hydrogen:high'], { from: 'user' })
	).rejects.toThrow();
	expect(runFactory).toHaveBeenCalledTimes(1);
});

test('passes current crop identities and only declared inputs through the live model boundary', async () => {
	const { paidStepModel, runLedger } =
		await import('../../../src/commands/development-tooling/factory-command/factoryRunModel');
	const { readRunSpec } =
		await import('../../../src/commands/development-tooling/factory-command/factoryRunLoad');
	const spec = readRunSpec(process.cwd(), 'UIPlanFactory');
	const step = spec.steps.find((s) => s.id === 'select-and-crop')!;
	const tally = { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] };
	const caller: FactoryRunModelCaller = async ({ model, prompt, schema }) => {
		expect.soft(prompt).not.toContain('unrelated-index');
		expect.soft(prompt).toContain('board-pixels');
		expect.soft(prompt).toContain('profile-button');
		const stale = { [selected]: { old: chosen }, [crops]: { old: rectangle } };
		expect.soft(schema.safeParse(stale).success).toBe(false);
		return { model, costUsd: 0, data: schema.parse(response) };
	};
	const ctx = { spec, ledger: runLedger(spec), tally, caller };
	const call = paidStepModel(ctx, step, { model: 'gemini-4-hydrogen', effort: 'medium' });
	const facts = {
		...cropFacts,
		'rendered artboard': { ...cropFacts['artboard captures'][0], png: 'board-pixels' },
		'DOM element inventory': ['profile-button'],
		repoModules: ['unrelated-index']
	};
	await expect(call({ prompt: 'Select parts', facts })).resolves.toEqual(response);
});
test('crop review requests observations for the actual batches and never model-made pictures', async () => {
	const step = planStep('review-crops');
	const checked = 'vision-checked crops';
	const verdicts = 'crop batch verdicts';
	const pictures = 'multi-size responsive pictures';
	const sample = { [checked]: [{ id: 'hero' }], [verdicts]: [], [pictures]: [{ png: 'fake' }] };
	const example = modelShape('UIPlanFactory', step, sample);
	expect(shapeHint(example)).toBe('');
	const batchId = 'batch-1';
	const box = { ...rectangle, batchId };
	const grouped = { 'needs-you': box, WorkSwitch: { ...box, y: 12 } };
	const { schema, hint, restore } = stepFields(step.outputs!, 'gpt-6-luna', example, {
		[crops]: grouped
	});
	const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
	expect(json.required).toEqual([checked, verdicts]);
	expect(hint).toContain(checked);
	expect(JSON.stringify(json)).not.toContain('hero');
	const crop = { batchId, artboardId: 'hub-tablet', status: 'pass', issues: [] };
	const rows = Object.keys(grouped).map((id) => ({ id, ...crop }));
	const batch = { batchId, verdict: 'pass', notes: 'Both boxes contain the whole label.' };
	const valid = { [checked]: rows, [verdicts]: [batch] };
	expect(restore(schema.parse(valid))).toEqual(valid);
	const refusal = {
		[checked]: [{ ...rows[0], status: 'fail', issues: ['clipped'] }, rows[1]],
		[verdicts]: [{ ...batch, verdict: 'fail' }]
	};
	expect(restore(schema.parse(refusal))).toEqual(refusal);
	for (const change of [
		{ [pictures]: ['fake'] },
		{ [checked]: [rows[1], rows[1]] },
		{ [checked]: [rows[0]] },
		{ [checked]: [rows[0], { ...rows[1], id: 'hero' }] },
		{ [checked]: [rows[0], { ...rows[1], batchId: 'other' }] },
		{ [checked]: [rows[0], { ...rows[1], artboardId: 'other' }] },
		{ [verdicts]: [] },
		{ [verdicts]: [batch, batch] },
		{ [verdicts]: [{ ...batch, notes: ' ' }] }
	])
		expect(schema.safeParse({ ...valid, ...change }).success).toBe(false);
});

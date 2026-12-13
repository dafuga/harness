import { z } from 'zod';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import { factoryRunDeps } from '../../../src/commands/development-tooling/factory-command/factoryRunDeps';
import {
	stepFields,
	modelShape,
	shapeHint,
	loadRunStep,
	readRunSpec
} from '../../../src/commands/development-tooling/factory-command/factoryRunLoad';
import { mockHostGuard } from '../../../src/commands/development-tooling/factory-command/factoryRunAdapters';

const steps = 'output/built-factories/UIPlanFactory/steps';
const spec = readRunSpec(process.cwd(), 'UIPlanFactory');
async function load(id: string) {
	const step = spec.steps.find((s) => s.id === id)!;
	const loaded = await loadRunStep(steps, step);
	const deps = factoryRunDeps({
		step,
		mock: true,
		actions: loaded.actions,
		model: loaded.model,
		tally: { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] },
		outsideAdapter: mockHostGuard,
		paidModel: async () => {
			throw Error('unexpected model call');
		}
	});
	return { ...loaded, deps };
}
test('scripted loader binds three distinct PNGs to the requested artboard widths', async () => {
	const { fn, deps } = await load('load-and-capture');
	const result = await fn({ manifestPath: 'design/checkout-page.manifest.json' }, deps);
	if (!result || typeof result !== 'object' || !('artboard captures' in result))
		throw Error('Missing artboard captures');
	const boards = result['artboard captures'] as Array<{
		id: string;
		width: number;
		height: number;
		png: string;
	}>;
	const sizes = boards.map(({ png, id, width, height }) => {
		const image = PNG.sync.read(Buffer.from(png, 'base64'));
		expect([image.width, image.height], 'decoded size must match the declared artboard').toEqual([
			width,
			height
		]);
		return [id, width, height];
	});
	expect(sizes).toEqual([
		['hub-desktop', 1440, 900],
		['hub-tablet', 768, 1024],
		['hub-phone', 390, 844]
	]);
	expect(new Set(boards.map((b) => b.png)).size).toBe(3);
	const render = deps['playwright.launch'] as (
		action: string,
		input: Record<string, unknown>
	) => Promise<unknown>;
	await expect(render('launch', { html: '<main/>', width: 401 })).rejects.toThrow();
});
test('scripted plan and shared names match flat selection and crop keys', async () => {
	const reply = async (id: string) => (await load(id)).model?.reply as Record<string, unknown>;
	const sections = (await reply('plan-sections'))['plan-sections output: page main sections'] as {
		id: string;
	}[];
	const shared = (await reply('plan-shared'))['plan-shared output: shared components'] as {
		name: string;
	}[];
	const selected = await reply('select-and-crop');
	const ids = [...sections.map((s) => s.id), ...shared.map((s) => s.name)];
	expect(ids).toEqual(['header', 'Badge']);
	for (const field of [
		'selected DOM elements per main section and shared component',
		'union bounding box crops'
	]) {
		const map = selected[field] as Record<string, { artboardId: string }>;
		expect(Object.keys(map)).toEqual(ids);
		expect(ids.map((id) => map[id].artboardId)).toEqual(['hub-tablet', 'hub-phone']);
	}
});

test('crop review requests observations for the actual batches and never model-made pictures', async () => {
	const step = spec.steps.find((s) => s.id === 'review-crops')!;
	const crops = 'union bounding box crops';
	const rectangle = { artboardId: 'hub-tablet', x: 54, y: 80, width: 200, height: 64 };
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

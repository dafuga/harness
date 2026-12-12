import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import { factoryRunDeps } from '../../../src/commands/development-tooling/factory-command/factoryRunDeps';
import {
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

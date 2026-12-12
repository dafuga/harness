import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test, vi } from 'vitest';
import { printSheetLabel } from './support/factories/factorySheetLabels';
import { withTempRepo } from './support/temporary';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { runFactoryRunStep as execute } from '../src/commands/development-tooling/factory-command/factoryRunStep';
import type { FactoryStepRun } from '../src/commands/development-tooling/factory-command/factoryRunStep.types';
import type { FactoryStepFn } from '../src/commands/development-tooling/factory-command/factoryBuild.types';
import { executeReviewPartsSheet as review } from '../output/built-factories/UIPlanFactory/steps/review-parts-sheet/review-parts-sheet';

const dir = 'output/build-plans/Example/run-1';
const folder = 'output/build-plans/<name>/run-*';
const sheet = 'generated parts sheet';
const writer = 'filesystem.write-plan';
const parts = ['A', 'B', 'C'];
const plan = {
	dir,
	parts,
	sections: [
		{ id: 'A', title: 'Overview' },
		{ id: 'B', title: 'Activity' }
	],
	shared: [{ name: 'C' }]
};
const box = (i: number) => ({ x: 1, y: 1 + i * 6, width: 8, height: 4, artboardId: 'wide' });
const encode = (image: PNG) => PNG.sync.write(image).toString('base64');

function paintCrop(source: PNG, i: number, fault: string) {
	const { x, y, width, height } = box(i);
	const marker = ((y + height - 1) * source.width + x + width - 1) * 4;
	source.data.set([12, 32 + i, 60, 255], marker);
	if (fault === 'flat ' + i) source.data.fill(255, marker, marker + 4);
	if (fault === 'dark' && i === 2)
		source.data.fill(
			Buffer.from('123456ff', 'hex'),
			y * source.width * 4,
			(y + height) * source.width * 4
		);
	if (fault === 'transparent' && i === 1) {
		for (let j = 0; j < height * source.width; j++) source.data[4 * (y * source.width + j) + 3] = 0;
	}
	return { x, y, width, height };
}

function pictures(fault: string) {
	const source = new PNG({ width: 10, height: 18 });
	source.data.fill(255);
	const image = new PNG({ width: 408, height: 292 });
	image.data.fill(Buffer.from('f0f4f8ff', 'hex'));
	for (const i of [0, 1, 2]) {
		const { x, y, width, height } = paintCrop(source, i, fault);
		printSheetLabel(image, 64 + i * 76, '0' + (i + 1), parts[i]);
		PNG.bitblt(source, image, x, y, width, height, 24, 116 + i * 76);
	}
	if (fault === 'wrong alpha') image.data[4 * (271 * image.width + 31) + 3]--;
	if (fault === 'swapped') PNG.bitblt(source, image, 1, 1, 8, 4, 24, 192);
	if (fault === 'missing') image.data.fill(255, 4 * 268 * image.width);
	return {
		png: encode(image),
		capture: { id: 'wide', width: 10, height: 18, png: encode(source) }
	};
}

function reviewInput(capture: unknown) {
	return {
		[folder]: dir,
		'plan.txt': 'Overview and activity',
		'plan.md': '### Overview',
		'routing decision: normal, mock, or shared-only': 'normal',
		'vision-checked crops': [...parts]
			.reverse()
			.map((id) => ({ id, artboardId: 'wide', status: 'pass', issues: [] })),
		'artboard captures': [capture],
		'union bounding box crops': { B: box(1), A: box(0), 'shared components': { C: box(2) } },
		'parts sheet rows': [{ row: '01', partId: 'spoof', nonempty: true }]
	};
}

async function run(root: string, fault: string) {
	const { png, capture } = pictures(fault);
	const paidModel = vi.fn(async ({ facts }: { facts: Record<string, unknown> }) => {
		expect(facts[sheet]).toEqual({ png });
		return {
			'parts sheet review verdict': 'FAIL',
			'completeness and accuracy feedback': JSON.stringify([{ category: fault, partId: 'B' }])
		};
	});
	const deps: FactoryStepRun['deps'] = {
		step: { id: 'save-plan', kind: 'code', outputs: [folder], outsideActions: [writer] },
		tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] },
		mock: false,
		outsideAdapter: hostOutsideAdapter(root, join(root, 'out')),
		paidModel
	};
	const fn: FactoryStepFn = async (_, tools) => {
		const write = (tools as Record<string, (a: string, q: unknown) => Promise<unknown>>)[writer];
		await write('write-plan', {
			path: dir + '/plan.json',
			encoding: 'utf-8',
			content: JSON.stringify(plan)
		});
		await write('write-plan', { path: dir + '/parts-sheet.png', encoding: 'base64', content: png });
		return { [folder]: dir };
	};
	const sleep = async () => {};
	const saved = await execute({ input: {}, loaded: { fn, actions: {} }, deps, sleep });
	expect(saved.receipt.status).toBe('passed');
	const step = {
		id: 'review-parts-sheet',
		kind: 'ai' as const,
		ai: { model: 'synthetic' },
		inputs: [sheet],
		outsideActions: ['ai.call']
	};
	const { receipt } = await execute({
		input: { ...reviewInput(capture), 'step-receipts': [saved.receipt] },
		loaded: { fn: review as FactoryStepFn, actions: {} },
		deps: { ...deps, step },
		sleep
	});
	return { receipt, paidModel };
}

test.each([
	'flat 0',
	'flat 1',
	'flat 2',
	'dark',
	'transparent',
	'wrong alpha',
	'swapped',
	'missing'
])('blocks %s row image before judgment even with labels and passing crop records', (fault) =>
	withTempRepo(async ({ root }) => {
		const { paidModel, receipt } = await run(root, fault);
		expect(paidModel, 'invalid image reached review').not.toHaveBeenCalled();
		expect(receipt).toMatchObject({ status: 'failed', errorCode: 'INVALID_INPUT' });
	})
);

test.each(['CLIPPED', 'MISSING'])(
	'three nonblank images still require review and preserve a %s verdict',
	(category) =>
		withTempRepo(async ({ root }) => {
			const { paidModel, receipt } = await run(root, category);
			expect(paidModel).toHaveBeenCalledTimes(1);
			expect(receipt).toMatchObject({ status: 'failed', errorCode: 'AI_VALIDATION_FAILED' });
			expect(receipt.error).toContain(category);
		})
);

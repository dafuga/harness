import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test, vi } from 'vitest';
import { withTempRepo } from './support/temporary';
import { printSheetLabel, visibleInk } from './support/factories/factorySheetLabels';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { runFactoryRunStep as execute } from '../src/commands/development-tooling/factory-command/factoryRunStep';
import type { FactoryStepRun } from '../src/commands/development-tooling/factory-command/factoryRunStep.types';
import type { FactoryStepFn } from '../src/commands/development-tooling/factory-command/factoryBuild.types';
import { executeReviewPartsSheet as review } from '../output/built-factories/UIPlanFactory/steps/review-parts-sheet/review-parts-sheet';

const dir = 'output/build-plans/Inbox/run-2';
const folder = 'output/build-plans/<name>/run-*';
const sheet = 'generated parts sheet';
const rows = 'parts sheet rows';
const writer = 'filesystem.write-plan';
const parts = ['toolbar-actions', 'SharedTag'];
const plan = {
	dir,
	parts,
	sections: [{ id: parts[0], title: 'Message actions', componentName: 'Toolbar' }],
	shared: [{ name: parts[1], componentName: 'SharedTag' }]
};
const checked = [...parts]
	.reverse()
	.map((id) => ({ id, artboardId: 'wide', batchId: 'batch-1', status: 'pass', issues: [] }));
const box = { x: 0, y: 0, width: 20, height: 8, artboardId: 'wide' };
const crops = { [parts[0]]: box, [parts[1]]: { ...box, y: 8 } };
const feedback = 'completeness and accuracy feedback';
const verdict = 'parts sheet review verdict';
function pictures(fault: string) {
	const board = new PNG({ width: 24, height: 16 });
	board.data.fill(255);
	// A dark 4x4 button. The negative fixtures remove or bisect it in the source itself.
	const widths = new Map([
		['missing', 0],
		['clipped', 2]
	]);
	const width = widths.get(fault) ?? 4;
	for (let y = 2; y < 6; y++)
		board.data.fill(Buffer.from('000000ff', 'hex'), (y * 24 + 12) * 4, (y * 24 + 12 + width) * 4);
	board.data.fill(Buffer.from('4b4b4bff', 'hex'), 24 * 8 * 4);
	visibleInk(board, 0);
	visibleInk(board, 8);
	const image = new PNG({ width: 408, height: 224, fill: true });
	for (const i of [0, 1]) {
		printSheetLabel(
			image,
			64 + i * 80,
			'0' + (i + 1),
			fault === 'mislabel' && i === 1 ? 'OtherTag' : parts[i]
		);
		PNG.bitblt(board, image, 0, (fault === 'swapped' ? 1 - i : i) * 8, 20, 8, 24, 116 + i * 80);
	}
	const png = PNG.sync.write(image).toString('base64');
	const capture = {
		id: 'wide',
		width: 24,
		height: 16,
		png: PNG.sync.write(board).toString('base64')
	};
	return { png, capture };
}
function inspect({ facts }: { facts: Record<string, unknown>; prompt: string }) {
	const { png } = facts[sheet] as { png: string };
	const image = PNG.sync.read(Buffer.from(png, 'base64'));
	const dark = (x: number) => image.data[4 * (image.width * 118 + 24 + x)] === 0;
	if (dark(12) && dark(15)) return { [verdict]: 'PASS', [feedback]: 'Complete' };
	const category = dark(12) ? 'CLIPPED' : 'MISSING';
	return { [verdict]: 'FAIL', [feedback]: JSON.stringify([{ category, partId: parts[0] }]) };
}
function request(fault: string) {
	if (fault === 'order') return { ...plan, parts: [...parts].reverse() };
	if (fault === 'duplicate') return { ...plan, parts: [parts[0], parts[0]] };
	return plan;
}
const step = {
	id: 'review-parts-sheet',
	kind: 'ai' as const,
	ai: { model: 'synthetic' },
	inputs: [sheet],
	outsideActions: ['ai.call']
};
async function run(root: string, fault = '') {
	const { png, capture } = pictures(fault);
	const paidModel = vi.fn(async (req: Parameters<typeof inspect>[0]) => inspect(req));
	const deps: FactoryStepRun['deps'] = {
		step: { id: 'save-plan', kind: 'code', outputs: [folder], outsideActions: [writer] },
		tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] },
		mock: false,
		outsideAdapter: hostOutsideAdapter(root, join(root, 'out')),
		paidModel
	};
	const fn: FactoryStepFn = async (_, tools) => {
		const write = (tools as Record<string, (a: string, q: unknown) => Promise<unknown>>)[writer];
		if (fault !== 'absent')
			await write('write-plan', {
				path: dir + '/plan.json',
				encoding: 'utf-8',
				content: JSON.stringify(request(fault))
			});
		await write('write-plan', { path: dir + '/parts-sheet.png', encoding: 'base64', content: png });
		return { [folder]: dir };
	};
	const saved = await execute({
		input: {},
		loaded: { fn, actions: {} },
		deps,
		sleep: async () => {}
	});
	expect(saved.receipt.status).toBe('passed');
	const output = join(root, 'out/files', dir);
	if (fault === 'tampered') writeFileSync(join(output, 'plan.json'), '{}');
	const input = {
		[folder]: dir,
		'step-receipts': [saved.receipt],
		'plan.txt': 'Message actions',
		'plan.md': '### 1. Message actions',
		'routing decision: normal, mock, or shared-only': 'normal',
		'vision-checked crops': fault === 'wrong ids' ? [checked[0], checked[0]] : checked,
		'artboard captures': [capture],
		'union bounding box crops': crops,
		[rows]: [{ partId: 'spoof' }]
	};
	const { receipt } = await execute({
		input,
		loaded: { fn: review as FactoryStepFn, actions: {} },
		deps: { ...deps, step },
		sleep: async () => {}
	});
	return { paidModel, receipt, output };
}
test('verified row identities follow rendered order, independent of check order and caller fields', async () => {
	await withTempRepo(async ({ root }) => {
		const { paidModel, receipt, output } = await run(root);
		expect(receipt.status).toBe('passed');
		const { facts, prompt } = paidModel.mock.calls[0][0];
		expect(facts[rows], 'expected verified row map').toEqual([
			{
				row: '01',
				partId: parts[0],
				printedLabel: 'TOOLBAR-ACTIONS',
				labelVerified: true,
				kind: 'section',
				title: 'Message actions',
				componentName: 'Toolbar'
			},
			{
				row: '02',
				partId: parts[1],
				printedLabel: 'SHAREDTAG',
				labelVerified: true,
				kind: 'shared',
				componentName: 'SharedTag'
			}
		]);
		expect(facts[sheet]).toEqual({
			png: readFileSync(join(output, 'parts-sheet.png')).toString('base64')
		});
		expect(prompt).toContain(rows);
		expect(prompt).toContain('pixels');
		expect(prompt).not.toContain('spoof');
	});
});
test.each(['missing', 'clipped'])(
	'%s button still blocks when the verified pixels match',
	async (fault) => {
		await withTempRepo(async ({ root }) => {
			const { receipt, paidModel } = await run(root, fault);
			expect(paidModel).toHaveBeenCalled();
			expect(receipt).toMatchObject({ status: 'failed', errorCode: 'AI_VALIDATION_FAILED' });
			expect(JSON.parse(receipt.error!)).toEqual({
				reason: 'PARTS_SHEET_REJECTED',
				issues: [{ category: fault.toUpperCase(), partId: parts[0] }]
			});
		});
	}
);
test.each(['mislabel', 'swapped', 'duplicate', 'order', 'wrong ids', 'absent', 'tampered'])(
	'rejects %s evidence before review',
	async (fault) => {
		await withTempRepo(async ({ root }) => {
			const { receipt, paidModel } = await run(root, fault);
			expect(receipt).toMatchObject({ status: 'failed', errorCode: 'INVALID_INPUT' });
			expect(paidModel).not.toHaveBeenCalled();
		});
	}
);

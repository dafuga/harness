import { join } from 'node:path';
import { unlinkSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { expect, test, vi } from 'vitest';
import { withTempRepo } from './support/temporary';
import { printSheetLabel, visibleInk } from './support/factories/factorySheetLabels';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { runFactoryRunStep as execute } from '../src/commands/development-tooling/factory-command/factoryRunStep';
import type { FactoryStepRun } from '../src/commands/development-tooling/factory-command/factoryRunStep.types';
import type { FactoryStepFn } from '../src/commands/development-tooling/factory-command/factoryBuild.types';
import { executeReviewPartsSheet as review } from '../output/built-factories/UIPlanFactory/steps/review-parts-sheet/review-parts-sheet';
import { executeCheckTablesAndPictures as check } from '../output/built-factories/UIPlanFactory/steps/check-tables-and-pictures/check-tables-and-pictures';

const dir = 'output/build-plans/Inbox/run-7';
const folder = 'output/build-plans/<name>/run-*';
const sheet = 'generated parts sheet';
const pictures = 'multi-size responsive pictures';
const writer = 'filesystem.write-plan';
const path = dir + '/parts-sheet.png';
function capture(width: number, height = 3) {
	const image = new PNG({ width, height });
	image.data.fill(255);
	if (width > 1) visibleInk(image, 0);
	return { id: 'board-' + width, width, height, png: PNG.sync.write(image).toString('base64') };
}
const image = new PNG({ width: 408, height: 138, fill: true });
const boards = [capture(4), capture(5), capture(6)];
printSheetLabel(image, 64, '01', 'Badge');
PNG.bitblt(PNG.sync.read(Buffer.from(boards[0].png, 'base64')), image, 0, 0, 2, 2, 24, 116);
const png = PNG.sync.write(image).toString('base64');
const plan = {
	[folder]: dir,
	'plan.txt': 'Inbox',
	'plan.md': '### 1. Inbox\n| Badge |',
	'vision-checked crops': [{ id: 'Badge', status: 'pass', artboardId: 'board-4', issues: [] }],
	'union bounding box crops': { Badge: { artboardId: 'board-4', x: 0, y: 0, width: 2, height: 2 } },
	'change-plan': 'Adapt Badge',
	'validated target name': 'Inbox',
	'parts sheet review verdict': 'approved',
	'final tables': [{ id: 'Badge' }],
	'artboard captures': boards,
	[pictures]: boards,
	'routing decision: normal, mock, or shared-only': 'normal'
};
const response = {
	'parts sheet review verdict': 'PASS',
	'completeness and accuracy feedback': 'Complete.'
};

const planWrite = {
	path: dir + '/plan.json',
	encoding: 'utf-8',
	content: JSON.stringify({ dir, parts: ['Badge'], sections: [], shared: [{ name: 'Badge' }] })
};
function fixture(root: string) {
	const host = hostOutsideAdapter(root, join(root, 'out'));
	const paidModel = vi.fn(async ({ facts }: { facts: Record<string, unknown> }) =>
		sheet in facts
			? response
			: {
					'check.json': { status: 'passed' },
					'run.json': { status: 'completed', check: 'passed' }
				}
	);
	const deps: FactoryStepRun['deps'] = {
		step: { id: 'save-plan', kind: 'code', outputs: [folder], outsideActions: [writer] },
		tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] },
		mock: false,
		outsideAdapter: host,
		paidModel
	};
	const receipts: unknown[] = [];
	const save = async (content = png, at = path) => {
		const fn: FactoryStepFn = async (_, tools) => {
			const write = (tools as Record<string, (a: string, r: unknown) => Promise<unknown>>)[writer];
			await write('write-plan', planWrite);
			await write('write-plan', { path: at, encoding: 'base64', content });
			return { [folder]: dir };
		};
		const result = await execute({
			input: plan,
			loaded: { fn, actions: {} },
			deps,
			sleep: async () => {}
		});
		receipts.push(result.receipt);
	};
	function run(final = false, patch: Record<string, unknown> = {}) {
		const id = final ? 'check-tables-and-pictures' : 'review-parts-sheet';
		const fn = (final ? check : review) as FactoryStepFn;
		const step = {
			id,
			kind: 'ai' as const,
			ai: { model: 'synthetic' },
			inputs: [final ? 'final pictures' : sheet],
			outsideActions: [writer, 'ai.call']
		};
		return execute({
			input: { ...plan, 'step-receipts': receipts, ...patch },
			loaded: { fn, actions: {} },
			deps: { ...deps, step },
			sleep: async () => {}
		});
	}
	return { save, run, paidModel, deps, file: join(root, 'out/files', path) };
}

test('the vision caller sees only the latest acknowledged sheet and all three capture bytes', async () => {
	await withTempRepo(async ({ root }) => {
		const app = fixture(root);
		await app.save(capture(9).png);
		await app.save();
		expect((await app.run()).receipt.status).toBe('passed');
		expect(app.paidModel.mock.calls[0][0].facts[sheet], 'current PNG required').toEqual({ png });
		expect((await app.run(true)).receipt.status).toBe('passed');
		expect(app.paidModel.mock.calls[1][0].facts['final pictures']).toEqual(boards);
	});
});

function sheetBytes(reason: string) {
	if (reason === 'invalid bytes') return 'not a png';
	if (reason === 'placeholder') return capture(1, 1).png;
	return png;
}

test.each([
	'absent',
	'other run',
	'unacknowledged',
	'invalid bytes',
	'placeholder',
	'deleted',
	'overwritten',
	'supplied',
	'failed save',
	'foreign tally'
])('refuses %s sheet before vision', async (reason) => {
	await withTempRepo(async ({ root }) => {
		const app = fixture(root);
		if (reason === 'unacknowledged') app.deps.outsideAdapter = async () => ({ ok: false });
		if (reason !== 'absent')
			await app.save(
				sheetBytes(reason),
				reason === 'other run' ? path.replace('run-7', 'run-6') : path
			);
		if (reason === 'deleted') unlinkSync(app.file);
		if (reason === 'overwritten') writeFileSync(app.file, Buffer.from(capture(11).png, 'base64'));
		const patch: Record<string, unknown> = {};
		if (reason === 'supplied') patch[sheet] = { png: capture(12).png };
		if (reason === 'failed save')
			patch['step-receipts'] = [{ stepId: 'save-plan', status: 'failed' }];
		if (reason === 'foreign tally')
			app.deps.tally = { ...app.deps.tally, actions: [...app.deps.tally.actions] };
		const result = await app.run(false, patch);
		expect(result.receipt.status).toBe('failed');
		expect(app.paidModel).not.toHaveBeenCalled();
	});
});

test.each([
	{ [pictures]: ['thumb.png', 'mobile.png', 'desktop.png'] },
	{ [pictures]: boards.slice(1) },
	{ [pictures]: [boards[0], boards[0], boards[2]] },
	{ [pictures]: [{ ...boards[0], width: 80 }, ...boards.slice(1)] },
	{ [pictures]: [{ ...boards[0], png: capture(9).png }, ...boards.slice(1)] },
	{ 'final pictures': ['looks good'] },
	{ 'artboard captures': undefined },
	{
		[pictures]: [capture(1, 1), ...boards.slice(1)],
		'artboard captures': [capture(1, 1), ...boards.slice(1)]
	}
])('final checks refuse incomplete or substituted pictures %#', async (patch) => {
	await withTempRepo(async ({ root }) => {
		const app = fixture(root);
		await app.save();
		expect((await app.run(true, patch)).receipt.status).toBe('failed');
		expect(app.paidModel).not.toHaveBeenCalled();
	});
});

test('normal steps never substitute Markdown or textual pictures when called directly', async () => {
	const model = vi.fn(async () => response);
	const unused = async () => {
		throw new Error('unexpected tool');
	};
	const deps = { model, 'ai.call': unused, tools: {}, 'filesystem.write-plan': unused };
	for (const image of [undefined, 'headings', { png: 'not an image' }]) {
		await expect(review({ ...plan, [sheet]: image }, deps)).rejects.toMatchObject({
			code: 'INVALID_INPUT'
		});
	}
	await expect(check({ ...plan, [pictures]: ['a', 'b', 'c'] }, deps)).rejects.toMatchObject({
		code: 'INVALID_INPUT'
	});
	expect(model).not.toHaveBeenCalled();
});

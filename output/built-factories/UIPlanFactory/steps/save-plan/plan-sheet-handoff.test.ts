import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test, vi } from 'vitest';
import { withTempRepo } from '../../../../../test/support/temporary';
import { hostOutsideAdapter } from '../../../../../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { factoryRunDeps } from '../../../../../src/commands/development-tooling/factory-command/factoryRunDeps';
import { readRunSpec } from '../../../../../src/commands/development-tooling/factory-command/factoryRunLoad';
import { runFactoryRunStep } from '../../../../../src/commands/development-tooling/factory-command/factoryRunStep';
import type { FactoryStepFn } from '../../../../../src/commands/development-tooling/factory-command/factoryBuild.types';
import type { FactoryRunTally } from '../../../../../src/commands/development-tooling/factory-command/factoryRun.types';
import { executeReviewPartsSheet as review } from '../review-parts-sheet/review-parts-sheet';
import { executeSavePlan as save } from './save-plan';
import { executeCheckTablesAndPictures as check } from '../check-tables-and-pictures/check-tables-and-pictures';
import { executePublishAndPostReview as publish } from '../publish-and-post-review/publish-and-post-review';

const dir = 'output/build-plans/Inbox/run-7';
const files = ['plan.txt', 'plan.md', 'plan.json', 'parts-sheet.png', 'check.json', 'run.json'];
const writer = 'filesystem.write-plan';
const section = {
	id: 'header',
	title: 'Inbox header',
	componentName: 'Header',
	path: 'src/pages/inbox/Header.svelte',
	content: 'Unread heading',
	sharedDependencies: ['Badge'],
	test: 'shows unread count',
	rows: [{ text: 'Inbox' }],
	hash: 'a'.repeat(64)
};
const badge = {
	name: 'Badge',
	description: 'Indicates the current unread count',
	componentName: 'Badge',
	path: 'src/shared/Badge.svelte',
	content: 'Show unread count',
	sharedDependencies: [],
	test: 'count',
	rows: ['1'],
	hash: 'b'.repeat(64)
};
// Each crop needs its own visible contrast, independent of the printed row label.
function capturePng(width: number) {
	const image = new PNG({ width, height: 3 });
	image.data.fill(255);
	image.data.writeUInt32BE(0x123456ff, 0);
	image.data.writeUInt32BE(0xa04512ff, (width + 2) * 4);
	return PNG.sync.write(image).toString('base64');
}

const captures = [{ id: 'desk', width: 4, height: 3, format: 'png', png: capturePng(4) }];
const crops = {
	header: { artboardId: 'desk', x: 0, y: 0, width: 2, height: 1 },
	'shared components': { Badge: { artboardId: 'desk', x: 2, y: 1, width: 2, height: 1 } }
};
const responsive = [
	...captures,
	{ id: 'tablet', width: 5, height: 3, png: capturePng(5) },
	{ id: 'phone', width: 6, height: 3, png: capturePng(6) }
];
const input = {
	'validated target name': 'Inbox',
	item: 'UI-1042',
	runId: 7,
	'routing decision: normal, mock, or shared-only': 'normal',
	'plan-sections output': [section],
	'plan-shared output': [badge],
	'change-fit classification per part': { header: 'adapt', Badge: 'keep' },
	'change-plan': 'Adapt the header, keep Badge.',
	'shared library index': [badge],
	'repo modules index': [section],
	'artboard captures': captures,
	'union bounding box crops': crops,
	'parts sheet review verdict': 'approved',
	'multi-size responsive pictures': responsive
};

test('a normal plan requires the declared sheet capability before writing any file', async () => {
	const write = vi.fn(async () => ({ ok: true }));
	await expect(save(input, { [writer]: write })).rejects.toMatchObject({ code: 'SAVE_FAILED' });
	expect(write).not.toHaveBeenCalled();
});

test('the sheet request preserves exact crop identities and build metadata', async () => {
	const writes: Record<string, unknown>[] = [];
	const write = Object.assign(
		async (_: string, req: Record<string, unknown>) => {
			writes.push(req);
			return { ok: true };
		},
		{ supportsPartsSheet: true }
	);
	await save(input, { [writer]: write });
	expect(writes[3]).toEqual({
		path: dir + '/parts-sheet.png',
		encoding: 'parts-sheet',
		content: { parts: ['header', 'Badge'], captures, crops }
	});
	expect(JSON.parse(String(writes[2].content))).toMatchObject({
		sections: [section],
		shared: [badge]
	});
});

test.each([
	{ path: '../Bad.svelte' },
	{ path: '/tmp/Bad.svelte' },
	{ path: 'src/app.ts' },
	{ sharedDependencies: [{}] }
])('rejects invalid component metadata %o', async (patch) => {
	const write = Object.assign(
		vi.fn(async () => ({ ok: true })),
		{ supportsPartsSheet: true }
	);
	await expect(
		save({ ...input, 'plan-sections output': [{ ...section, ...patch }] }, { [writer]: write })
	).rejects.toMatchObject({ code: 'INVALID_INPUT' });
	expect(write).not.toHaveBeenCalled();
});

test('verified renderer commits six run files or refuses before a legacy writer receives anything', async () => {
	await withTempRepo(async ({ root, git }) => {
		writeFileSync(join(root, 'seed'), 'seed');
		git('add', 'seed');
		git('commit', '-qm', 'seed');
		const host = hostOutsideAdapter(root, join(root, 'out'));
		const tally: FactoryRunTally = { paidCalls: 0, modelCalls: 0, costUsd: 0, actions: [] };
		const paidModel = vi.fn(async ({ facts }: { facts: Record<string, unknown> }) =>
			'generated parts sheet' in facts
				? {
						'parts sheet review verdict': 'approved',
						'completeness and accuracy feedback': 'Matches.'
					}
				: {
						'check.json': { status: 'passed' },
						'run.json': { status: 'completed', check: 'passed' }
					}
		);
		const deps = { mock: false, tally, outsideAdapter: host, paidModel };
		const spec = readRunSpec(process.cwd(), 'UIPlanFactory');
		const receipts: unknown[] = [];
		const bag: Record<string, unknown> = {
			...input,
			'artboard captures': responsive,
			'vision-checked crops': ['Badge','header'].map(id=>({id,artboardId:'desk',status:'pass',issues:[]})),
			'step-receipts': receipts
		};
		async function execute(id: string, fn: FactoryStepFn) {
			const step = spec.steps.find((s) => s.id === id)!;
			const result = await runFactoryRunStep({
				input: bag,
				loaded: { fn, actions: {} },
				deps: { ...deps, step },
				sleep: async () => {}
			});
			receipts.push(result.receipt);
			Object.assign(bag, result.outputs);
			return result.receipt;
		}
		const step = spec.steps.find((s) => s.id === 'save-plan')!;
		const write = factoryRunDeps({ ...deps, step, actions: {} })[writer] as {
			supportsPartsSheet?: boolean;
		};
		const saved = await execute('save-plan', save as FactoryStepFn);
		if (!write.supportsPartsSheet) {
			expect(saved).toMatchObject({ status: 'failed', errorCode: 'SAVE_FAILED' });
			expect(tally.actions).toEqual([]);
			return;
		}
		expect(saved.status).toBe('passed');
		expect((await execute('review-parts-sheet', review as FactoryStepFn)).status).toBe('passed');
		expect((await execute('check-tables-and-pictures', check as FactoryStepFn)).status).toBe(
			'passed'
		);
		expect(paidModel.mock.calls[1][0].facts['final pictures']).toEqual(responsive);
		expect(JSON.parse(String(bag['run.json'])).outputs).toEqual(files);
		const calls: unknown[] = [];
		await publish(bag, {
			'git.commit': (action, req) => {
				calls.push(req.paths);
				return host('git.commit', action, req);
			},
			'git.push-registry': async (_, req) => ({ ok: true, ref: req.ref }),
			'git.push-build-plans': async (_, req) => ({ ok: true, ref: req.ref }),
			'tracker.flag-review': async () => ({ ok: true, item: input.item })
		});
		expect(calls).toEqual([files.map((f) => dir + '/' + f)]);
		const prefix = 'out/files/' + dir + '/';
		expect(git('diff', '--name-only', 'HEAD^', 'HEAD').split('\n')).toEqual(
			files.map((f) => prefix + f).sort()
		);
		const path = prefix + 'parts-sheet.png';
		expect(readFileSync(join(root, path)).subarray(1, 4).toString()).toBe('PNG');
		expect(paidModel.mock.calls[0][0].facts['generated parts sheet']).toEqual({
			png: readFileSync(join(root, path)).toString('base64')
		});
		expect(paidModel.mock.calls[0][0].facts['parts sheet rows']).toMatchObject([
			{ row: '01', partId: section.id, title: section.title, kind: 'section' },
			{ row: '02', partId: badge.name, kind: 'shared' }
		]);
		expect(git('rev-parse', 'HEAD:' + path)).toBe(git('hash-object', path));
		expect(JSON.parse(git('show', 'HEAD:' + prefix + 'plan.json'))).toMatchObject({
			sections: [section],
			shared: [badge]
		});
	});
});

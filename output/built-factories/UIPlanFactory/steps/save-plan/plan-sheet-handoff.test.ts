import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { withTempRepo } from '../../../../../test/support/temporary';
import { hostOutsideAdapter } from '../../../../../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { factoryRunDeps } from '../../../../../src/commands/development-tooling/factory-command/factoryRunDeps';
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
const captures = [
	{
		id: 'desk',
		format: 'png',
		png: 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC'
	}
];
const crops = {
	header: { x: 0, y: 0, width: 2, height: 1 },
	'shared components': { Badge: { x: 2, y: 1, width: 1, height: 1 } }
};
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
	'final pictures': [{ id: 'header' }]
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
		const actions: {
			stepId: string;
			action: string;
			request: Record<string, unknown>;
			mock: boolean;
		}[] = [];
		const deps = factoryRunDeps({
			step: { id: 'save-plan', outsideActions: [writer] },
			mock: true,
			testActions: new Set([writer + ':write-plan']),
			tally: { paidCalls: 0, modelCalls: 0, costUsd: 0, actions },
			actions: {},
			outsideAdapter: host,
			paidModel: async () => {
				throw Error('unexpected model');
			}
		});
		const write = deps[writer] as Parameters<typeof save>[1][typeof writer] & {
			supportsPartsSheet?: boolean;
		};
		if (!write.supportsPartsSheet) {
			await expect(save(input, { [writer]: write })).rejects.toMatchObject({ code: 'SAVE_FAILED' });
			expect(actions).toEqual([]);
			return;
		}
		const saved = await save(input, { [writer]: write });
		const checked = await check(
			{ ...input, ...saved },
			{
				[writer]: write,
				tools: {},
				'ai.call': async () => {
					throw Error('unexpected model');
				},
				model: async () => ({
					'check.json': { status: 'passed' },
					'run.json': { status: 'completed', check: 'passed' }
				})
			}
		);
		expect(JSON.parse(String(checked['run.json'])).outputs).toEqual(files);
		const calls: unknown[] = [];
		await publish(
			{ ...input, ...saved, ...checked },
			{
				'git.commit': (action, req) => {
					calls.push(req.paths);
					return host('git.commit', action, req);
				},
				'git.push-registry': async (_, req) => ({ ok: true, ref: req.ref }),
				'git.push-build-plans': async (_, req) => ({ ok: true, ref: req.ref }),
				'tracker.flag-review': async () => ({ ok: true, item: input.item })
			}
		);
		expect(calls).toEqual([files.map((f) => dir + '/' + f)]);
		const prefix = 'out/files/' + dir + '/';
		expect(git('diff', '--name-only', 'HEAD^', 'HEAD').split('\n')).toEqual(
			files.map((f) => prefix + f).sort()
		);
		const path = prefix + 'parts-sheet.png';
		expect(readFileSync(join(root, path)).subarray(1, 4).toString()).toBe('PNG');
		expect(git('rev-parse', 'HEAD:' + path)).toBe(git('hash-object', path));
		expect(JSON.parse(git('show', 'HEAD:' + prefix + 'plan.json'))).toMatchObject({
			sections: [section],
			shared: [badge]
		});
	});
});

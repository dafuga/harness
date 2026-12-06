import { rmSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { readSheetBands } from '../../../src/commands/development-tooling/build-command/buildSheet';
import { orderBands } from '../../../src/commands/development-tooling/build-command/buildSheetHtml';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import {
	readLiveReceipt,
	writeLiveReceipt
} from '../../../src/commands/development-tooling/build-command/liveReceipt';
import type {
	LiveReceipt,
	PageJudgment
} from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import { createTempDirectory, withTempRepo } from '../../support/temporary';
import {
	allSixSizes,
	dim,
	makeLightOnlyFolders,
	makeSixScreenFolders,
	writeFixture
} from './buildPageJudgeFixture';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

describe('assembled whole-page sheet bands across viewports and themes', () => {
	let root = '';
	afterEach(() => {
		if (root) rmSync(root, { recursive: true, force: true });
		root = '';
	});

	test('includes desktop, tablet and phone comparisons in light and dark themes', async () => {
		const dirs = await makeSixScreenFolders();
		root = dirs.root;
		const bands = orderBands(
			await readSheetBands({
				plan: dirs.plan,
				tested: dirs.tested,
				parts: [{ name: 'SizesPage', kind: 'page', image: 'artboard-0.png', stem: 'artboard-0' }]
			})
		);
		expect(
			bands.map((b) => [b.name, b.verdict, dim(b.design), dim(b.built), b.lines.length])
		).toEqual([
			['SizesPage (desktop · light)', 'pass', '1280x800', '1280x800', 0],
			['SizesPage (tablet · light)', 'fail', '834x1194', '834x1194', 1],
			['SizesPage (phone · light)', 'pass', '390x844', '390x844', 0],
			['SizesPage (desktop · dark)', 'fail', '1280x800', '1280x800', 1],
			['SizesPage (tablet · dark)', 'pass', '834x1194', '834x1194', 0],
			['SizesPage (phone · dark)', 'pass', '390x844', '390x844', 0]
		]);
		expect(bands[1].lines[0]).toContain('heading 24px');
		expect(bands[3].lines[0]).toContain('background rgb(22,32,43)');
	});

	test('omits unjudged dark bands when no dark artboard exists and keeps light tablet muted', async () => {
		const dirs = await makeLightOnlyFolders();
		root = dirs.root;
		const bands = await readSheetBands({
			plan: dirs.plan,
			tested: dirs.tested,
			parts: [{ name: 'LightPage', kind: 'page', image: 'artboard-0.png', stem: 'artboard-0' }]
		});
		expect(bands.map((b) => [b.name, b.verdict, dim(b.design), dim(b.built)])).toEqual([
			['LightPage (desktop · light)', 'pass', '1440x900', '1440x900'],
			['LightPage (tablet · light)', undefined, undefined, undefined],
			['LightPage (phone · light)', 'pass', '390x844', '390x844']
		]);
	});
});

describe('LiveReceipt records whole-page viewport and theme judgment summary', () => {
	let out = '';
	afterEach(() => {
		if (out) rmSync(out, { recursive: true, force: true });
		out = '';
	});

	test('runTaskBuild records passing and failing tablet/dark page verdicts on the receipt', async () => {
		out = await createTempDirectory('build-page-receipt-');
		const plan = buildPlanFixture();
		const sizes = allSixSizes({
			'light:tablet': { verdict: 'fail', failures: 1 },
			'dark:phone': { verdict: 'fail', failures: 2 }
		});
		const pageReport = {
			...{
				part: 'HubListsPage',
				kind: 'page',
				target: 'packages/hub/src/routes/lists/+page.svelte'
			},
			...{ verdict: 'fail', rows: 4, sizes, failures: [], notes: [], screenshots: [] }
		};
		writeFixture(out, 'artboard-0.json', JSON.stringify(pageReport));
		const fake = fakePorts((module) => ({ checkPassed: module !== 'hub.HubListsPage' }));
		const rowsFile = `${plan.folder}/part-rows.json`;
		fake.ports.judge = async () => ({ rows: rowsFile, hash: 'deadbeef', out });
		const origSource = fake.ports.source;
		const partNames = ['Pill', 'List row', 'Header', 'Lists table', 'HubListsPage'];
		const fixedRows = JSON.stringify({
			parts: partNames.map((part) => ({ part, rows: [] })),
			page: []
		});
		fake.ports.source = async (path) => (path === rowsFile ? fixedRows : origSource(path));
		const saved: LiveReceipt[] = [];
		const result = await runTaskBuild(receiptFixture(plan), plan, fake.ports, async (next) => {
			saved.push(JSON.parse(JSON.stringify(next)) as LiveReceipt);
		});
		expect(result.status).toBe('build-blocked');
		expect(result.pageJudgment).toEqual({
			...{ part: 'HubListsPage', verdict: 'fail', sizes, judged: 6, passed: 4, failed: 2 }
		});
		expect(saved.at(-1)?.pageJudgment).toEqual(result.pageJudgment);
	});
});

describe('LiveReceipt branch persistence preserves pageJudgment', () => {
	test('writeLiveReceipt and readLiveReceipt round-trip pageJudgment', () =>
		withTempRepo(async ({ root, git }) => {
			const previous = process.cwd();
			process.chdir(root);
			try {
				writeFixture(root, 'README.md', 'fixture\n');
				git('add', '.');
				git('commit', '-qm', 'init');
				const baseCommit = git('rev-parse', 'HEAD');
				const pageJudgment: PageJudgment = {
					...{ part: 'HubListsPage', verdict: 'pass', sizes: allSixSizes() },
					...{ judged: 6, passed: 6, failed: 0 }
				};
				const inventory = {
					...{
						baseCommit,
						operation: 'create' as const,
						target: null,
						components: [],
						canvases: []
					},
					specification: { path: 'specification/lists.md', hash: baseCommit }
				};
				const receipt: LiveReceipt = {
					...receiptFixture(),
					status: 'built',
					inventory,
					pageJudgment
				};
				await writeLiveReceipt(receipt);
				expect((await readLiveReceipt(receipt.item))?.receipt.pageJudgment).toEqual(pageJudgment);
			} finally {
				process.chdir(previous);
			}
		}));
});

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { readSheetBands } from '../../../src/commands/development-tooling/build-command/buildSheet';
import { orderBands } from '../../../src/commands/development-tooling/build-command/buildSheetHtml';
import { runTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import {
	readLiveReceipt,
	writeLiveReceipt
} from '../../../src/commands/development-tooling/build-command/liveReceipt';
import type { LiveReceipt } from '../../../src/commands/development-tooling/build-command/liveReceipt.types';
import type { SizeVerdict } from '../../../src/commands/development-tooling/build-command/part-tester/partThemes.types';
import { syntheticPng } from '../../support/syntheticPng';
import { createTempDirectory, withTempRepo } from '../../support/temporary';
import { buildPlanFixture, fakePorts, receiptFixture } from './buildTaskFixture';

interface ExpectedPageJudgment {
	part: string;
	verdict: 'pass' | 'fail';
	sizes: SizeVerdict[];
	judged: number;
	passed: number;
	failed: number;
}

type ReceiptWithPageJudgment = LiveReceipt & { pageJudgment?: ExpectedPageJudgment };

const allSixSizes = (overrides: Partial<Record<string, Partial<SizeVerdict>>> = {}): SizeVerdict[] =>
	(['light', 'dark'] as const).flatMap((theme) =>
		(
			[
				['desktop', '1280x800'],
				['tablet', '834x1194'],
				['phone', '390x844']
			] as const
		).map(([size, viewport]) => ({
			size,
			theme,
			verdict: 'pass' as const,
			viewport,
			failures: 0,
			...overrides[`${theme}:${size}`]
		}))
	);

const dim = (picture?: { width: number; height: number }) =>
	picture ? `${picture.width}x${picture.height}` : undefined;

describe('assembled whole-page sheet bands across viewports and themes', () => {
	let root = '';
	afterEach(() => {
		if (root) rmSync(root, { recursive: true, force: true });
		root = '';
	});

	test('includes desktop, tablet and phone comparisons in light and dark themes with per-screen verdicts', async () => {
		root = await createTempDirectory('build-page-sheet-');
		const plan = join(root, 'plan/SizesPage/run-test');
		const tested = join(root, 'tested');
		mkdirSync(plan, { recursive: true });
		mkdirSync(tested, { recursive: true });
		const write = (dir: string, file: string, data: string | Buffer) =>
			writeFileSync(join(dir, file), data);

		write(plan, 'artboard-0.png', syntheticPng(1280, 800));
		write(plan, 'artboard-0.dark.png', syntheticPng(1280, 800));
		write(plan, 'artboard-1.png', syntheticPng(834, 1194));
		write(plan, 'artboard-1.dark.png', syntheticPng(834, 1194));
		write(plan, 'artboard-2.png', syntheticPng(390, 844));
		write(plan, 'artboard-2.dark.png', syntheticPng(390, 844));
		write(
			plan,
			'run.json',
			JSON.stringify({
				sizes: {
					views: [
						{ size: 'desktop', theme: 'light', viewport: '1280x800', image: 'artboard-0.png' },
						{ size: 'desktop', theme: 'dark', viewport: '1280x800', image: 'artboard-0.dark.png' },
						{ size: 'tablet', theme: 'light', viewport: '834x1194', image: 'artboard-1.png' },
						{ size: 'tablet', theme: 'dark', viewport: '834x1194', image: 'artboard-1.dark.png' },
						{ size: 'phone', theme: 'light', viewport: '390x844', image: 'artboard-2.png' },
						{ size: 'phone', theme: 'dark', viewport: '390x844', image: 'artboard-2.dark.png' }
					]
				}
			})
		);

		write(tested, 'artboard-0.built-1280x800.png', syntheticPng(1280, 800));
		write(tested, 'artboard-0.tablet-834x1194.png', syntheticPng(834, 1194));
		write(tested, 'artboard-0.phone-390x844.png', syntheticPng(390, 844));
		write(tested, 'artboard-0.dark.built-1280x800.png', syntheticPng(1280, 800));
		write(tested, 'artboard-0.dark.tablet-834x1194.png', syntheticPng(834, 1194));
		write(tested, 'artboard-0.dark.phone-390x844.png', syntheticPng(390, 844));

		const sizes = allSixSizes({
			'light:tablet': { verdict: 'fail', failures: 1 },
			'dark:desktop': { verdict: 'fail', failures: 1 }
		});
		const report = {
			part: 'SizesPage',
			kind: 'page',
			verdict: 'fail',
			rows: 2,
			sizes,
			failures: [
				{
					row: 't1',
					check: 'tablet',
					size: 'tablet',
					viewport: '834x1194',
					expected: 'heading 24px',
					seen: 'heading 18px'
				},
				{
					row: 'artboard-0.dark.png',
					check: 'picture',
					theme: 'dark',
					viewport: '1280x800',
					expected: 'background rgb(22,32,43)',
					seen: 'background rgb(255,255,255)'
				}
			],
			notes: [],
			screenshots: [
				join(tested, 'artboard-0.built-1280x800.png'),
				join(tested, 'artboard-0.tablet-834x1194.png'),
				join(tested, 'artboard-0.phone-390x844.png'),
				join(tested, 'artboard-0.dark.built-1280x800.png'),
				join(tested, 'artboard-0.dark.tablet-834x1194.png'),
				join(tested, 'artboard-0.dark.phone-390x844.png')
			],
			picture: { built: join(tested, 'artboard-0.built-1280x800.png') }
		};
		write(tested, 'artboard-0.json', JSON.stringify(report));

		const bands = await readSheetBands({
			plan,
			tested,
			parts: [{ name: 'SizesPage', kind: 'page', image: 'artboard-0.png', stem: 'artboard-0' }]
		});
		const ordered = orderBands(bands);

		expect(
			ordered.map((band) => ({
				name: band.name,
				verdict: band.verdict,
				design: dim(band.design),
				built: dim(band.built),
				lines: band.lines.length
			}))
		).toEqual([
			{
				name: 'SizesPage (desktop · light)',
				verdict: 'pass',
				design: '1280x800',
				built: '1280x800',
				lines: 0
			},
			{
				name: 'SizesPage (tablet · light)',
				verdict: 'fail',
				design: '834x1194',
				built: '834x1194',
				lines: 1
			},
			{
				name: 'SizesPage (phone · light)',
				verdict: 'pass',
				design: '390x844',
				built: '390x844',
				lines: 0
			},
			{
				name: 'SizesPage (desktop · dark)',
				verdict: 'fail',
				design: '1280x800',
				built: '1280x800',
				lines: 1
			},
			{
				name: 'SizesPage (tablet · dark)',
				verdict: 'pass',
				design: '834x1194',
				built: '834x1194',
				lines: 0
			},
			{
				name: 'SizesPage (phone · dark)',
				verdict: 'pass',
				design: '390x844',
				built: '390x844',
				lines: 0
			}
		]);
		expect(ordered[1].lines[0]).toContain('heading 24px');
		expect(ordered[3].lines[0]).toContain('background rgb(22,32,43)');
	});

	test('omits unjudged dark bands when no dark artboard exists and keeps light tablet muted', async () => {
		root = await createTempDirectory('build-page-sheet-light-');
		const plan = join(root, 'plan/LightPage/run-test');
		const tested = join(root, 'tested');
		mkdirSync(plan, { recursive: true });
		mkdirSync(tested, { recursive: true });
		writeFileSync(join(plan, 'artboard-0.png'), syntheticPng(1440, 900));
		writeFileSync(join(plan, 'artboard-1.png'), syntheticPng(390, 844));
		writeFileSync(join(tested, 'artboard-0.example-1440x900.png'), syntheticPng(1440, 900));
		writeFileSync(join(tested, 'artboard-0.phone-390x844.png'), syntheticPng(390, 844));

		const sizes: SizeVerdict[] = [
			{ size: 'desktop', theme: 'light', verdict: 'pass', viewport: '1440x900', failures: 0 },
			{
				size: 'tablet',
				theme: 'light',
				verdict: 'not judged',
				failures: 0,
				why: 'the approved design has no tablet artboard'
			},
			{ size: 'phone', theme: 'light', verdict: 'pass', viewport: '390x844', failures: 0 },
			{
				size: 'desktop',
				theme: 'dark',
				verdict: 'not judged',
				failures: 0,
				why: 'the approved design draws no dark theme'
			},
			{
				size: 'tablet',
				theme: 'dark',
				verdict: 'not judged',
				failures: 0,
				why: 'the approved design draws no dark theme'
			},
			{
				size: 'phone',
				theme: 'dark',
				verdict: 'not judged',
				failures: 0,
				why: 'the approved design draws no dark theme'
			}
		];
		writeFileSync(
			join(tested, 'artboard-0.json'),
			JSON.stringify({
				part: 'LightPage',
				kind: 'page',
				verdict: 'pass',
				rows: 1,
				sizes,
				failures: [],
				notes: [],
				screenshots: [
					join(tested, 'artboard-0.example-1440x900.png'),
					join(tested, 'artboard-0.phone-390x844.png')
				]
			})
		);

		const bands = await readSheetBands({
			plan,
			tested,
			parts: [{ name: 'LightPage', kind: 'page', image: 'artboard-0.png', stem: 'artboard-0' }]
		});
		expect(bands.map((band) => [band.name, band.verdict, dim(band.design), dim(band.built)])).toEqual(
			[
				['LightPage (desktop · light)', 'pass', '1440x900', '1440x900'],
				['LightPage (tablet · light)', undefined, undefined, undefined],
				['LightPage (phone · light)', 'pass', '390x844', '390x844']
			]
		);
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
			part: 'HubListsPage',
			kind: 'page',
			target: 'packages/hub/src/routes/lists/+page.svelte',
			verdict: 'fail',
			rows: 4,
			sizes,
			failures: [],
			notes: [],
			screenshots: []
		};
		writeFileSync(join(out, 'artboard-0.json'), JSON.stringify(pageReport));

		const fake = fakePorts((module) => ({ checkPassed: module !== 'hub.HubListsPage' }));
		fake.ports.judge = async () => ({
			rows: `${plan.folder}/part-rows.json`,
			hash: 'deadbeef',
			out
		});
		const rowsFile = `${plan.folder}/part-rows.json`;
		const origSource = fake.ports.source;
		fake.ports.source = async (path) => {
			if (path === rowsFile) {
				return JSON.stringify({
					parts: [
						{ part: 'Pill', rows: [] },
						{ part: 'List row', rows: [] },
						{ part: 'Header', rows: [] },
						{ part: 'Lists table', rows: [] },
						{ part: 'HubListsPage', rows: [] }
					],
					page: []
				});
			}
			return origSource(path);
		};

		const saved: ReceiptWithPageJudgment[] = [];
		const result = (await runTaskBuild(receiptFixture(plan), plan, fake.ports, async (next) => {
			saved.push(structuredClone(next) as ReceiptWithPageJudgment);
		})) as ReceiptWithPageJudgment;

		expect(result.status).toBe('build-blocked');
		expect(result.pageJudgment).toEqual({
			part: 'HubListsPage',
			verdict: 'fail',
			sizes,
			judged: 6,
			passed: 4,
			failed: 2
		});
		expect(saved.at(-1)?.pageJudgment).toEqual(result.pageJudgment);
	});

	test('writeLiveReceipt and readLiveReceipt round-trip pageJudgment on the receipt branch', () =>
		withTempRepo(async ({ root, git }) => {
			const previous = process.cwd();
			process.chdir(root);
			try {
				writeFileSync(join(root, 'README.md'), 'fixture\n');
				git('add', '.');
				git('commit', '-qm', 'init');
				const baseCommit = git('rev-parse', 'HEAD');
				const sizes = allSixSizes();
				const pageJudgment: ExpectedPageJudgment = {
					part: 'HubListsPage',
					verdict: 'pass',
					sizes,
					judged: 6,
					passed: 6,
					failed: 0
				};
				const receipt: ReceiptWithPageJudgment = {
					...receiptFixture(),
					status: 'built',
					inventory: {
						baseCommit,
						operation: 'create',
						target: null,
						specification: null,
						components: [],
						canvases: []
					},
					pageJudgment
				};
				await writeLiveReceipt(receipt);
				const read = await readLiveReceipt(receipt.item);
				expect((read?.receipt as ReceiptWithPageJudgment | undefined)?.pageJudgment).toEqual(
					pageJudgment
				);
			} finally {
				process.chdir(previous);
			}
		}));
});

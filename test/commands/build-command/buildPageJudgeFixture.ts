import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SizeVerdict } from '../../../src/commands/development-tooling/build-command/part-tester/partThemes.types';
import { syntheticPng } from '../../support/syntheticPng';
import { createTempDirectory } from '../../support/temporary';

const viewports = [
	['desktop', '1280x800'],
	['tablet', '834x1194'],
	['phone', '390x844']
] as const;

export const allSixSizes = (
	overrides: Partial<Record<string, Partial<SizeVerdict>>> = {}
): SizeVerdict[] =>
	(['light', 'dark'] as const).flatMap((theme) =>
		viewports.map(([size, viewport]) => ({
			...{ size, theme, verdict: 'pass' as const, viewport, failures: 0 },
			...overrides[`${theme}:${size}`]
		}))
	);

export const dim = (picture?: { width: number; height: number }) =>
	picture ? `${picture.width}x${picture.height}` : undefined;

export const writeFixture = (dir: string, file: string, data: string | Buffer) =>
	writeFileSync(join(dir, file), data);

const sixBoards: [string, number, number][] = [
	['artboard-0.png', 1280, 800],
	['artboard-0.dark.png', 1280, 800],
	['artboard-1.png', 834, 1194],
	['artboard-1.dark.png', 834, 1194],
	['artboard-2.png', 390, 844],
	['artboard-2.dark.png', 390, 844]
];

const sixViews = [
	{ size: 'desktop', theme: 'light', viewport: '1280x800', image: 'artboard-0.png' },
	{ size: 'desktop', theme: 'dark', viewport: '1280x800', image: 'artboard-0.dark.png' },
	{ size: 'tablet', theme: 'light', viewport: '834x1194', image: 'artboard-1.png' },
	{ size: 'tablet', theme: 'dark', viewport: '834x1194', image: 'artboard-1.dark.png' },
	{ size: 'phone', theme: 'light', viewport: '390x844', image: 'artboard-2.png' },
	{ size: 'phone', theme: 'dark', viewport: '390x844', image: 'artboard-2.dark.png' }
];

const sixShots: [string, number, number][] = [
	['artboard-0.built-1280x800.png', 1280, 800],
	['artboard-0.tablet-834x1194.png', 834, 1194],
	['artboard-0.phone-390x844.png', 390, 844],
	['artboard-0.dark.built-1280x800.png', 1280, 800],
	['artboard-0.dark.tablet-834x1194.png', 834, 1194],
	['artboard-0.dark.phone-390x844.png', 390, 844]
];

export async function makeSixScreenFolders() {
	const root = await createTempDirectory('build-page-sheet-');
	const [plan, tested] = [join(root, 'plan/SizesPage/run-test'), join(root, 'tested')];
	mkdirSync(plan, { recursive: true });
	mkdirSync(tested, { recursive: true });
	for (const [file, w, h] of sixBoards) writeFixture(plan, file, syntheticPng(w, h));
	writeFixture(plan, 'run.json', JSON.stringify({ sizes: { views: sixViews } }));
	for (const [file, w, h] of sixShots) writeFixture(tested, file, syntheticPng(w, h));
	const sizes = allSixSizes({
		'light:tablet': { verdict: 'fail', failures: 1 },
		'dark:desktop': { verdict: 'fail', failures: 1 }
	});
	const failures = [
		{
			...{ row: 't1', check: 'tablet', size: 'tablet', viewport: '834x1194' },
			...{ expected: 'heading 24px', seen: 'heading 18px' }
		},
		{
			...{ row: 'artboard-0.dark.png', check: 'picture', theme: 'dark', viewport: '1280x800' },
			...{ expected: 'background rgb(22,32,43)', seen: 'background rgb(255,255,255)' }
		}
	];
	const report = {
		...{ part: 'SizesPage', kind: 'page', verdict: 'fail', rows: 2, sizes, failures, notes: [] },
		screenshots: sixShots.map(([file]) => join(tested, file)),
		picture: { built: join(tested, 'artboard-0.built-1280x800.png') }
	};
	writeFixture(tested, 'artboard-0.json', JSON.stringify(report));
	return { root, plan, tested };
}

export async function makeLightOnlyFolders() {
	const root = await createTempDirectory('build-page-sheet-light-');
	const [plan, tested] = [join(root, 'plan/LightPage/run-test'), join(root, 'tested')];
	mkdirSync(plan, { recursive: true });
	mkdirSync(tested, { recursive: true });
	writeFixture(plan, 'artboard-0.png', syntheticPng(1440, 900));
	writeFixture(plan, 'artboard-1.png', syntheticPng(390, 844));
	writeFixture(tested, 'artboard-0.example-1440x900.png', syntheticPng(1440, 900));
	writeFixture(tested, 'artboard-0.phone-390x844.png', syntheticPng(390, 844));
	const noDark = { verdict: 'not judged' as const, failures: 0, why: 'no dark theme' };
	const sizes: SizeVerdict[] = [
		{ size: 'desktop', theme: 'light', verdict: 'pass', viewport: '1440x900', failures: 0 },
		{ size: 'tablet', theme: 'light', verdict: 'not judged', failures: 0, why: 'no tablet' },
		{ size: 'phone', theme: 'light', verdict: 'pass', viewport: '390x844', failures: 0 },
		{ size: 'desktop', theme: 'dark', ...noDark },
		{ size: 'tablet', theme: 'dark', ...noDark },
		{ size: 'phone', theme: 'dark', ...noDark }
	];
	const screenshots = [
		join(tested, 'artboard-0.example-1440x900.png'),
		join(tested, 'artboard-0.phone-390x844.png')
	];
	const report = {
		...{
			part: 'LightPage',
			kind: 'page',
			verdict: 'pass',
			rows: 1,
			sizes,
			failures: [],
			notes: []
		},
		screenshots
	};
	writeFixture(tested, 'artboard-0.json', JSON.stringify(report));
	return { root, plan, tested };
}

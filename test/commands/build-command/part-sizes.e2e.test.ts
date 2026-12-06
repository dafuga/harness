import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
	fixBuildJudge,
	pageJudgmentFromReport
} from '../../../src/commands/development-tooling/build-command/buildJudge';
import {
	readSheetBands,
	writeBuildSheet
} from '../../../src/commands/development-tooling/build-command/buildSheet';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	doneCard,
	mockPlan,
	sizesFolder,
	sizesPage,
	sizesRows,
	sizesWorkspace
} from './designSizesFixture';

const target = 'packages/hub/src/components/projects-sessions/DoneCard.svelte';
const pageTarget = 'packages/hub/src/routes/sizes/+page.svelte';
const { PATH, HOME, TMPDIR, LD_LIBRARY_PATH } = process.env;
let workspace: Awaited<ReturnType<typeof sizesWorkspace>>;
let fixed: BuildRows;
let out: string;

beforeAll(async () => {
	workspace = await sizesWorkspace();
	const { root } = workspace;
	out = join(root, '.cache/out');
	const { plan } = await mockPlan(root);
	await fixBuildJudge(root, plan, { PATH, HOME, TMPDIR, LD_LIBRARY_PATH });
	fixed = JSON.parse(readFileSync(join(root, sizesRows), 'utf8')) as BuildRows;
}, 240_000);
afterAll(() => workspace?.remove());

/** The section built one way and judged as its task check judges it. */
async function judged(stem: string, source: string) {
	mkdirSync(dirname(join(workspace.root, target)), { recursive: true });
	writeFileSync(join(workspace.root, target), source);
	const argv = ['--part', 'Done card', '--kind', 'section', '--target', target];
	argv.push('--rows', sizesRows, '--out', out, '--stem', stem);
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	const verdicts = report.sizes!.map(({ theme, size, verdict }) => `${theme} ${size} ${verdict}`);
	return { exit, report, verdicts };
}
const every = (verdict: (theme: string, size: string) => string) =>
	['light', 'dark'].flatMap((theme) =>
		['desktop', 'tablet', 'phone'].map((size) => `${theme} ${size} ${verdict(theme, size)}`)
	);

describe('the contract stage on a design in three sizes', () => {
	test('fixes the section rows at each size, in both themes, with a picture a theme', () => {
		const card = fixed.parts.find((part) => part.part === 'Done card')!;
		for (const rows of [card, card.dark!]) {
			expect(rows.tablet).toMatchObject({ width: 834, height: 1194, absent: [] });
			expect(rows.phone).toMatchObject({ width: 390, height: 844, absent: [] });
			expect(rows.tablet!.rows.map((row) => row.look?.style?.fontSize)).toEqual([24, 14]);
		}
		expect(card.picture).toBe('main-0.png');
		expect(card.dark!.picture).toBe('main-0.dark.png');
		expect(existsSync(join(workspace.root, sizesFolder, card.dark!.picture!))).toBe(true);
		expect(card.dark!.style?.background).not.toEqual(card.style?.background);
	});
});

describe('a part judged on that design', () => {
	test('reports desktop, tablet and phone in both themes, each at its own size', async () => {
		const { exit, report, verdicts } = await judged('matching', doneCard());
		expect(report.failures).toEqual([]);
		expect(exit).toBe(0);
		expect(verdicts).toEqual(every(() => 'pass'));
		expect(report.sizes!.map((one) => one.viewport)).toEqual(
			Array(2).fill(['1280x800', '834x1194', '390x844']).flat()
		);
		const shots = report.screenshots.map((path) => basename(path));
		for (const stem of ['matching', 'matching.dark'])
			for (const shot of ['example-1280x800', 'tablet-834x1194', 'phone-390x844'])
				expect(shots).toContain(`${stem}.${shot}.png`);
	}, 180_000);

	test('a literal colour that only the light theme draws fails the dark theme alone', async () => {
		const { exit, report, verdicts } = await judged('literal', doneCard({ literal: true }));
		expect(exit).toBe(1);
		expect(report.failures.every((row) => row.theme === 'dark')).toBe(true);
		expect(verdicts.slice(0, 3)).toEqual(every(() => 'pass').slice(0, 3));
		expect(verdicts[3]).toBe('dark desktop fail');
	}, 180_000);

	test('a heading kept small on the tablet fails the tablet alone, in both themes', async () => {
		const built = doneCard({ tabletHeading: 18 });
		const { exit, report, verdicts } = await judged('tablet', built);
		expect(exit).toBe(1);
		expect(report.failures.every((row) => row.size === 'tablet')).toBe(true);
		expect(verdicts).toEqual(every((_, size) => (size === 'tablet' ? 'fail' : 'pass')));
	}, 180_000);
});

/** Assembled whole page wrapping the section markup at desktop, tablet and phone in both themes. */
function assembledPage({ literal = false, tabletHeading = 24 } = {}) {
	const ground = literal ? '#ffffff' : 'var(--hx-fixture-ground)';
	return `<main><section><h3>Done today</h3><p>Bread and oat milk</p></section></main>
<style>
	main { box-sizing: border-box; min-height: 100vh; padding: 16px; background: ${ground}; color: var(--hx-fixture-ink); }
	section { box-sizing: border-box; width: 400px; margin: 0; padding: 12px; border: 1px solid var(--hx-fixture-line); background: ${ground}; color: var(--hx-fixture-ink); font: 14px/20px Arial, sans-serif; }
	h3 { margin: 0 0 8px; font: 700 20px/28px Arial, sans-serif; letter-spacing: 0; color: var(--hx-fixture-ink); }
	p { margin: 0; font: 14px/20px Arial, sans-serif; }
	@media (max-width: 1100px) { section { width: 600px; } h3 { font-size: ${tabletHeading}px; } }
	@media (max-width: 600px) { section { width: 340px; } h3 { font-size: 18px; } }
</style>
`;
}

async function judgedPage(stem: string, source: string) {
	mkdirSync(dirname(join(workspace.root, pageTarget)), { recursive: true });
	writeFileSync(join(workspace.root, pageTarget), source);
	const argv = ['--part', sizesPage, '--kind', 'page', '--target', pageTarget];
	argv.push('--rows', sizesRows, '--out', out, '--stem', stem);
	const prev = process.env.HARNESS_BUILD_MOCK_EYE;
	process.env.HARNESS_BUILD_MOCK_EYE = 'real';
	try {
		const exit = await partTesterCheck(argv, workspace.root);
		const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
		const verdicts = report.sizes!.map(({ theme, size, verdict }) => `${theme} ${size} ${verdict}`);
		return { exit, report, verdicts };
	} finally {
		if (prev === undefined) delete process.env.HARNESS_BUILD_MOCK_EYE;
		else process.env.HARNESS_BUILD_MOCK_EYE = prev;
	}
}

describe('an assembled kind:page judged across desktop, tablet and phone (light + dark)', () => {
	test('passes all six viewports/themes, records receipt judgment, and renders six sheet bands', async () => {
		const { exit, report, verdicts } = await judgedPage('page-matching', assembledPage());
		expect(report.failures).toEqual([]);
		expect(exit).toBe(0);
		expect(verdicts).toEqual(every(() => 'pass'));
		expect(pageJudgmentFromReport(report)).toEqual({
			part: sizesPage,
			verdict: 'pass',
			sizes: report.sizes,
			judged: 6,
			passed: 6,
			failed: 0
		});
		const planDir = join(workspace.root, sizesFolder);
		const parts = [
			{ name: sizesPage, kind: 'page' as const, image: 'artboard-0.png', stem: 'page-matching' }
		];
		const bands = await readSheetBands({ plan: planDir, tested: out, parts });
		expect(
			bands.map((band) => [band.name, band.verdict, Boolean(band.design), Boolean(band.built)])
		).toEqual([
			[`${sizesPage} (desktop · light)`, 'pass', true, true],
			[`${sizesPage} (tablet · light)`, 'pass', true, true],
			[`${sizesPage} (phone · light)`, 'pass', true, true],
			[`${sizesPage} (desktop · dark)`, 'pass', true, true],
			[`${sizesPage} (tablet · dark)`, 'pass', true, true],
			[`${sizesPage} (phone · dark)`, 'pass', true, true]
		]);
		const sheetPath = join(out, 'page-sheet.png');
		await writeBuildSheet({
			...{ title: sizesPage, root: workspace.root, plan: planDir, tested: out, parts },
			...{ out: sheetPath, ...(LD_LIBRARY_PATH ? { libs: LD_LIBRARY_PATH } : {}) }
		});
		expect(existsSync(sheetPath)).toBe(true);
	}, 180_000);
});

describe('an assembled kind:page catches tablet and dark-theme mismatches', () => {
	test('fails tablet mismatch and dark-theme mismatch on the assembled page', async () => {
		const tablet = await judgedPage('page-tablet-fail', assembledPage({ tabletHeading: 18 }));
		expect(tablet.exit).toBe(1);
		expect(tablet.verdicts).toEqual(every((_, size) => (size === 'tablet' ? 'fail' : 'pass')));
		expect(pageJudgmentFromReport(tablet.report)).toMatchObject({
			verdict: 'fail',
			judged: 6,
			passed: 4,
			failed: 2
		});

		const dark = await judgedPage('page-dark-fail', assembledPage({ literal: true }));
		expect(dark.exit).toBe(1);
		expect(dark.verdicts.slice(0, 3)).toEqual(every(() => 'pass').slice(0, 3));
		expect(dark.verdicts[3]).toBe('dark desktop fail');
		expect(pageJudgmentFromReport(dark.report)).toMatchObject({
			verdict: 'fail',
			judged: 6
		});
	}, 180_000);
});

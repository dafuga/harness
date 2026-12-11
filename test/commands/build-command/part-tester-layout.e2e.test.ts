import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { judgeExistingFile } from '../../../src/commands/development-tooling/build-command/buildExistingJudge';
import type {
	BuildPart,
	TaskBuild
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import { pngPixels } from '../../../src/commands/development-tooling/build-command/part-tester/pngPixels';
import { partTesterHash } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	frameProps,
	planProofShell,
	proofFrame,
	proofHeader,
	proofPlainTabBar,
	proofSidebar,
	proofSideShell,
	proofTabBar,
	sidebarProps,
	tabProps
} from './partLayoutFixture';
import { fixtureCheckArgv, partTesterWorkspace, realPlanFolder } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;
const rows = `${realPlanFolder}/part-rows.json`;

/** A fixture part judged on its fixed rows; `more` are further check arguments. */
async function judged(part: string[], stem: string, props: object, more: string[] = []) {
	const argv = [...fixtureCheckArgv(out, part, stem, props), ...more];
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	return {
		exit,
		report,
		failures: report.failures,
		shots: report.screenshots.map((s) => basename(s))
	};
}

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	await planProofShell(workspace.root);
});
afterAll(() => workspace?.remove());

describe('a shared layout part in the tester', () => {
	test('a sidebar whose crop spans the height is given that height, and judged as a component', async () => {
		// A sidebar takes its height from the app's shell: alone it is only as tall as its links.
		const side = await judged(proofSidebar, 'proof-sidebar', sidebarProps);
		expect(side).toMatchObject({ exit: 0, failures: [] });
		expect(side.shots).toEqual([
			'proof-sidebar.example-800x600.png',
			'proof-sidebar.swap-800x600.png',
			'proof-sidebar.built-204x600.png',
			'proof-sidebar.design-204x600.png'
		]);
		expect(side.report.picture).toMatchObject({
			design: { width: 200, height: 600, background: [250, 252, 254] },
			seen: { width: 200, height: 600, background: [250, 252, 254] }
		});
	}, 180_000);

	test('the same sidebar judged as a plain component is only as tall as its content', async () => {
		const [name, file] = proofSidebar;
		const plain = await judged([name, file, 'component'], 'proof-sidebar', sidebarProps);
		expect(plain.exit).toBe(1);
		expect(plain.failures[0]).toMatchObject({
			check: 'picture',
			expected:
				'the part 200x600 px, the size the design crop draws it (each side within 2px or 4%)',
			seen: '200x108 px; these sizes are the part alone: each picture also shows room around it (4px right of it), so a picture file is larger than its part by that room'
		});
	}, 180_000);
});

describe('a shared layout part with a content slot', () => {
	const side = { x: 200, y: 0, width: 600, height: 600 };
	const failed = {
		...{ row: 'slot:page-content', check: 'slot', viewport: '800x600' },
		expected:
			'the placeholder child passed as `children` fills the page-content slot: 600x600 px at 200,0 on the artboard (each side within 2px or 4%)'
	};

	test('a shell is rendered with a dashed placeholder child in its slot, and judged on its own region', async () => {
		const shell = await judged(proofSideShell, 'proof-side-shell', sidebarProps);
		expect(shell).toMatchObject({ exit: 0, failures: [] });
		expect(shell.report.shell).toEqual({
			name: 'page-content',
			from: 'derived',
			box: side,
			seen: side
		});
		// The whole shell is pictured with its placeholder; its own region is held against the crop.
		expect(shell.shots).toEqual([
			'proof-side-shell.example-800x600.png',
			'proof-side-shell.swap-800x600.png',
			'proof-side-shell.built-204x600.png',
			'proof-side-shell.design-204x600.png'
		]);
		expect(shell.report.picture).toMatchObject({
			design: { width: 200, height: 600, background: [250, 252, 254] },
			seen: { width: 200, height: 600, background: [250, 252, 254] }
		});
		// The picture a sheet shows has the placeholder's dashed line in the slot, and only there.
		const whole = pngPixels(readFileSync(join(out, 'proof-side-shell.example-800x600.png')));
		const dashes = [0, 0];
		for (let at = 0; at < whole.data.length; at += 4)
			if (whole.data.slice(at, at + 3).join() === '122,134,153')
				dashes[(at / 4) % whole.width < side.x ? 0 : 1]++;
		expect(dashes[0]).toBe(0);
		expect(dashes[1]).toBeGreaterThan(400);
	}, 180_000);

	test('a layout that does not render its children, or not where the slot is, fails', async () => {
		const none = await judged(proofSideShell, 'shell-none', { ...sidebarProps, wrong: 'none' });
		expect(none.exit).toBe(1);
		expect(none.failures).toContainEqual({
			...failed,
			seen: 'no placeholder in the page: the layout does not render its children'
		});
		const moved = await judged(proofSideShell, 'shell-moved', { ...sidebarProps, wrong: 'moved' });
		expect(moved.exit).toBe(1);
		expect(moved.failures).toContainEqual({ ...failed, seen: '600x600 px at 240,0' });
	}, 240_000);
});

describe('a layout part whose slot lies in its own crop, or on the phone', () => {
	test('a frame is held against its crop with the slot left out of the comparison', async () => {
		const frame = await judged(proofFrame, 'proof-frame', frameProps);
		expect(frame).toMatchObject({ exit: 0, failures: [] });
		const body = { x: 401, y: 60, width: 399, height: 540 };
		expect(frame.report.shell).toMatchObject({ name: 'dialog-body', box: body, seen: body });
		// Judged as a plain component nothing is left out: the crop's body is missing from it.
		const [name, file] = proofFrame;
		const plain = await judged([name, file, 'component'], 'proof-frame', frameProps);
		expect(plain.exit).toBe(1);
		expect(plain.failures.map((failure) => failure.check)).toContain('picture');
		expect(plain.report.shell).toBeUndefined();
	}, 240_000);
});

describe('a slotted layout crop with a dashed placeholder', () => {
	test('a plan crop with a dashed placeholder in its slot still passes drift and picture checks', async () => {
		const cropPath = join(workspace.root, realPlanFolder, 'proof-frame.png');
		const saved = readFileSync(cropPath);
		const pixels = pngPixels(saved);
		const copy = new Uint8Array(pixels.data);
		for (let y = 60; y < pixels.height; y++)
			for (let x = 5; x < pixels.width; x++)
				copy.set([246, 245, 240, 255], (y * pixels.width + x) * 4);
		const { PNG } = await import('pngjs');
		const png = new PNG({ width: pixels.width, height: pixels.height });
		png.data = Buffer.from(copy);
		const { writeFileSync } = await import('node:fs');
		writeFileSync(cropPath, PNG.sync.write(png));
		try {
			const slotted = await judged(proofFrame, 'proof-frame-placeholder', frameProps);
			expect(slotted).toMatchObject({ exit: 0, failures: [] });
		} finally {
			writeFileSync(cropPath, saved);
		}
	}, 180_000);

	test('a header inside a dialog surface cannot pass when built transparent on the page background', async () => {
		// Run 157 (PageHeader): transparent header passed on blue-grey backdrop while showing beige alone.
		const filled = await judged(proofHeader, 'proof-header', frameProps);
		expect(filled).toMatchObject({ exit: 0, failures: [] });
		const bare = await judged(proofHeader, 'proof-header-bare', { ...frameProps, bare: true });
		expect(bare.exit).toBe(1);
		expect(bare.failures).toContainEqual(
			expect.objectContaining({
				check: 'picture',
				row: 'proof-header.png',
				expected:
					'background rgb(250,252,254) (white) behind the content, as the design crop draws it',
				seen: 'no background of its own: rgb(242,239,227) (light yellow) shows from behind the part'
			})
		);
	}, 180_000);

	test('a phone tab bar is judged at the size its rows give, not at the desktop size', async () => {
		const bar = await judged(proofTabBar, 'proof-tabbar', tabProps);
		expect(bar).toMatchObject({ exit: 0, failures: [] });
		expect(bar.shots.slice(0, 2)).toEqual([
			'proof-tabbar.example-390x600.png',
			'proof-tabbar.swap-390x600.png'
		]);
		const above = { x: 0, y: 0, width: 390, height: 544 };
		expect(bar.report.shell).toMatchObject({ name: 'page-content', box: above, seen: above });
		// Its crop was cut from the phone artboard: it is held against that render, not the desktop's.
		expect(bar.shots).toContain('proof-tabbar.design-390x60.png');
		// A bar without a slot, as today's plans have it, is a plain part at the phone size.
		const plain = await judged(proofPlainTabBar, 'proof-plain-tabbar', tabProps);
		expect(plain).toMatchObject({ exit: 0, failures: [] });
		expect(plain.shots[0]).toBe('proof-plain-tabbar.example-390x600.png');
		expect(plain.report.shell).toBeUndefined();
		expect(plain.report.picture).toMatchObject({ seen: { width: 390, height: 56 } });
	}, 180_000);
});

describe('an existing layout component judged by the build itself', () => {
	/** The build's record of the sidebar as a part it does not build: the file is there already. */
	const existing = (kind: BuildPart['kind']) =>
		({
			...{ name: proofSidebar[0], kind, component: 'ProofSidebar', image: 'proof-sidebar.png' },
			...{ target: `packages/hub/src/components/${proofSidebar[1]}`, test: 'unused.test.ts' },
			...{ uses: [], reused: false, existing: {}, stages: [] }
		}) as unknown as BuildPart;
	const judge = async () => ({
		rows,
		hash: await partTesterHash(workspace.root, rows),
		out: join(workspace.root, '.cache/existing'),
		libs: process.env.LD_LIBRARY_PATH
	});

	test('the real port runs the tester on the file as it is: no worker, no test of its own', async () => {
		const part = existing('layout');
		const build = { judge: await judge(), parts: [part] } as unknown as TaskBuild;
		const same = await judgeExistingFile(workspace.root, build, part);
		expect(same).toEqual({ passed: true, detail: '6 rows seen' });
		// Judged as a plain component it is 108 pixels tall: the port gives every difference.
		const plain = existing('component');
		const differs = await judgeExistingFile(workspace.root, { ...build, parts: [plain] }, plain);
		expect(differs.passed).toBe(false);
		expect(differs.detail).toMatch(
			/^proof-sidebar\.png \[picture\] expected: the part 200x600 px, the size the design crop draws it \(each side within 2px or 4%\); seen: 200x108 px; these sizes are the part alone: each picture also shows room around it \(4px right of it\)[^|]+ \| proof-sidebar\.png \[picture\] expected: /
		);
	}, 240_000);
});

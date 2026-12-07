import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { pageLooks } from '../../../src/commands/development-tooling/build-command/designLook';
import {
	inspectPlanBoard,
	saveRenderedArtboard
} from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { renderedCropBoxes } from '../../../src/commands/development-tooling/build-command/designCropCandidates';
import { lookArtboard, planLookArtboard, savePlanRender } from './partLookFixture';
import { partTesterWorkspace, realPlanFolder } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
const rows = `${realPlanFolder}/part-rows.json`;
const env = () => ({ PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR });
const libs = process.env.LD_LIBRARY_PATH;
const fixedRows = () =>
	JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as {
		look?: string;
		viewport?: object;
		moved?: object[];
		read?: object;
		parts: (Record<'picture' | 'unpictured', string | undefined> & {
			part: string;
			region?: object;
			box?: { x: number };
			style?: object;
			rows: { id: string; kind: string; look?: { style?: object } }[];
		})[];
	};
const named = (fixed: ReturnType<typeof fixedRows>, name: string) =>
	fixed.parts.find((part) => part.part === name)!;

describe('the guard of the look facts', () => {
	afterEach(() => workspace?.remove());

	test('a plan element the artboard draws elsewhere stops the build before any part work', async () => {
		// Build #1 (HubScheduledDialog, plan run-Gg8bGp): all 87 elements had moved, each part's
		// tester note said "look not judged", and 12 of 14 parts passed without a look.
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		const tree = join(workspace.root, realPlanFolder, 'elements.json');
		const elements = JSON.parse(readFileSync(tree, 'utf8')) as { rect: { x: number } }[];
		elements[1].rect.x += 2;
		writeFileSync(tree, JSON.stringify(elements));
		// The refusal names the parts, the first moved element with both boxes, and the cure.
		const refusal = new RegExp(
			"^The design's look could not be read for 3 of 3 parts of HubListDetailPage " +
				'\\((?=[^)]*Done card)(?=[^)]*Done ends)[^)]*\\): ' +
				'e2 is at \\d+,\\d+ \\d+x\\d+ in the plan and at \\d+,\\d+ \\d+x\\d+ in the approved artboard as it renders now\\. ' +
				'These parts cannot be judged against the design, so no part work was started\\. ' +
				'Re-plan the page \\(harness plan page HubListDetailPage\\) and build again\\.$'
		);
		const real = { ...env(), LD_LIBRARY_PATH: libs };
		await expect(fixBuildJudge(workspace.root, plan, real)).rejects.toThrow(refusal);
		// Nothing is fixed for a worker to be briefed from: no rows, no fact file.
		expect(existsSync(join(workspace.root, rows))).toBe(false);
		expect(existsSync(join(workspace.root, realPlanFolder, 'part-facts'))).toBe(false);
		// A MOCK rehearsal reads the same looks and stops at the same place.
		const mock = { ...real, HARNESS_BUILD_MOCK_RUNNER: '1' };
		await expect(fixBuildJudge(workspace.root, plan, mock)).rejects.toThrow(refusal);
	}, 120_000);

	test('a plan that saved its own render is read from that file at that size', async () => {
		// Plan run-Gg8bGp measured the open dialog; the design tree read again drew it closed, and
		// e4 was at 945,22 164x26 in the plan and at 12,18 195x24 in that second render.
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		const centred = lookArtboard
			.replace('.card {', '.card { margin: 40px auto;')
			.replace(/<meta[^>]+>/, '');
		await savePlanRender(workspace.root, centred, { width: 1000, height: 700 });
		const judge = await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		expect(judge?.rows).toBe(rows);
		const fixed = fixedRows();
		expect(fixed.look).toBeUndefined();
		expect(fixed.moved).toBeUndefined();
		expect(JSON.stringify(fixed)).not.toContain('"unread"');
		// The card is 426px wide and centred in the 1000px the plan measured: nowhere else.
		const card = named(fixed, 'Done card');
		expect(card.box).toMatchObject({ x: 287, y: 40 });
		expect(card.rows.filter((row) => row.look)).toHaveLength(7);
		expect(card).toMatchObject({ surfaces: [{ id: 'e1' }] });
		// The rows are stamped with what was read: the approved artboard, the size, the elements.
		const show = ['rev-parse', 'HEAD:designs/lists/ListDesktop.html'];
		const blob = String(execFileSync('git', show, { cwd: workspace.root })).trim();
		const viewport = { width: 1000, height: 700 };
		expect(fixed.read).toEqual({ blob, viewport, elements: 9, scheme: 'body-document-order' });
		// A render saved from another version of the design proves nothing of the approved one.
		const record = join(workspace.root, realPlanFolder, 'artboard-render.json');
		const other = 'ab'.repeat(20);
		writeFileSync(record, JSON.stringify({ html: 'artboard-0.html', blob: other, viewport }));
		await expect(
			fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs })
		).rejects.toThrow(
			`The plan was made from another version of the design: its saved render is of artboard abababab, the approved one is ${blob.slice(0, 8)}. No part can be judged against the design, so no part work was started. Re-plan the page (harness plan page HubListDetailPage) and build again.`
		);
	}, 120_000);

	test('a plan that saved its measured looks builds from them even when fonts wrap differently later', async () => {
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		const viewport = { width: 800, height: 600 };
		const measured = await inspectPlanBoard(workspace.root, lookArtboard, async (page) => {
			await page.setViewportSize(viewport);
			const elements = await renderedCropBoxes(page);
			const looks = await pageLooks(page);
			return { elements, looks };
		});
		const show = ['rev-parse', 'HEAD:designs/lists/ListDesktop.html'];
		const blob = String(execFileSync('git', show, { cwd: workspace.root })).trim();
		const run = join(workspace.root, realPlanFolder);
		await saveRenderedArtboard(run, { path: 'designs/lists/ListDesktop.html', blob }, {
			html: lookArtboard,
			viewport,
			elements: measured.elements,
			looks: measured.looks,
			picture: { file: 'artboard-0.png' }
		} as Parameters<typeof saveRenderedArtboard>[2]);
		// Simulate a build host whose fonts render 2x wider so a live re-render would wrap and fail.
		writeFileSync(
			join(run, 'artboard-0.html'),
			lookArtboard.replace('font: 14px/20px sans-serif;', 'font: 28px/36px serif;')
		);
		const real = { ...env(), LD_LIBRARY_PATH: libs };
		const judge = await fixBuildJudge(workspace.root, plan, real);
		expect(judge?.rows).toBe(rows);
		const fixed = fixedRows();
		expect(fixed.look).toBeUndefined();
		expect(fixed.moved).toBeUndefined();
		expect(named(fixed, 'Done card').rows.filter((row) => row.look)).toHaveLength(7);
		// Mutating elements.json invalidates the stored looks digest so tampering still refuses.
		const tree = join(run, 'elements.json');
		const tampered = JSON.parse(readFileSync(tree, 'utf8')) as { rect: { x: number } }[];
		tampered[1].rect.x += 2;
		writeFileSync(tree, JSON.stringify(tampered));
		await expect(fixBuildJudge(workspace.root, plan, real)).rejects.toThrow(
			/The design's look could not be read/
		);
	}, 120_000);
});

describe('plan staleness against design commit and 1px render drift', () => {
	afterEach(() => workspace?.remove());

	test('a 1px artboard render drift keeps the plan current, while a new approved design commit makes it stale', async () => {
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		const tree = join(workspace.root, realPlanFolder, 'elements.json');
		const elements = JSON.parse(readFileSync(tree, 'utf8')) as { rect: { height: number } }[];
		elements[0].rect.height -= 1;
		writeFileSync(tree, JSON.stringify(elements));
		const real = { ...env(), LD_LIBRARY_PATH: libs };
		const judge = await fixBuildJudge(workspace.root, plan, real);
		expect(judge?.rows).toBe(rows);
		const fixed = fixedRows();
		expect(fixed.look).toBeUndefined();
		expect(fixed.moved).toBeUndefined();
		expect(JSON.stringify(fixed)).not.toContain('"unread"');
		// A new approved design commit in designs/pages makes the plan stale even when the desktop blob matches.
		execFileSync('git', ['commit', '--allow-empty', '-q', '-m', 'feat: approve revised design'], {
			cwd: workspace.root
		});
		const nextRevision = String(
			execFileSync('git', ['rev-parse', 'HEAD'], { cwd: workspace.root })
		).trim();
		const manifest = join(workspace.root, 'designs/pages/HubListDetailPage.json');
		const approved = JSON.parse(readFileSync(manifest, 'utf8')) as { revision: string };
		writeFileSync(manifest, JSON.stringify({ ...approved, revision: nextRevision }));
		await expect(fixBuildJudge(workspace.root, plan, real)).rejects.toThrow(
			/The design's look could not be read for any part of HubListDetailPage: The plan was made from another version of the design.*Re-plan the page/
		);
	}, 120_000);
});

describe('the guard of the design pictures', () => {
	afterEach(() => workspace?.remove());

	test('a part without its design picture stops the build before any part work', async () => {
		// Daniel: "not judged = fail, never pass". No crop to hold a built part against, no worker.
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		unlinkSync(join(workspace.root, realPlanFolder, 'done-ends.png'));
		const bare = {
			...plan,
			main: plan.main.map((part, at) => (at ? { ...part, image: null } : part))
		};
		// Each part is marked with why it has no picture; the refusal says the same words.
		await expect(
			fixBuildJudge(workspace.root, bare, { ...env(), LD_LIBRARY_PATH: libs })
		).rejects.toThrow(
			'There is no design picture to prove 2 of 3 parts of HubListDetailPage against (Done card, Done ends): the plan names no design crop for this part; the plan folder does not hold done-ends.png. These parts can never pass the shared tester, so no part work was started. Re-plan the page (harness plan page HubListDetailPage) and build again.'
		);
		expect(existsSync(join(workspace.root, rows))).toBe(false);
	}, 120_000);
});

describe('the style facts of a build, read from the approved artboard', () => {
	afterEach(() => workspace?.remove());

	test('the style each element draws is fixed with the rows and told to the worker', async () => {
		// Build #1 (HubScheduledDialog): the Schedule button and the count badges were built dark
		// brown for light yellow and grey; no fact held a colour, a border, a radius or a weight.
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		const card = named(fixedRows(), 'Done card');
		const line = 'rgb(178,184,191)';
		const sized = { width: expect.any(Number), height: expect.any(Number) };
		// The crop root: the card's box. An element that paints nothing has no box facts.
		expect(card.style).toEqual({
			...{ id: 'e1', ...sized, width: 426 },
			...{ border: { width: 1, line: 'solid', colour: line }, padding: [12, 12, 12, 12] }
		});
		// Typography is held as numbers: the artboard sets every text on 20px lines, untracked.
		const type = { letterSpacing: 0, lineHeight: 20 };
		const link = { colour: 'rgb(0,0,238)', fontSize: 14, fontWeight: 400, ...type };
		const chip = { border: { width: 1, line: 'dashed', colour: line }, padding: [4, 8, 4, 8] };
		// Each design element is told once: its box where it paints one, its own text where it has any.
		expect(card.rows.map(({ id, kind, look }) => [id, kind, look?.style])).toEqual([
			['e2', 'text', { colour: 'rgb(0,0,0)', fontSize: 16.4, fontWeight: 700, ...type }],
			['e5', 'text', { colour: 'rgb(0,0,0)', fontSize: 14, fontWeight: 700, ...type }],
			['e6', 'text', { ...sized, height: 30, ...chip, ...link }],
			['e6', 'control', undefined],
			['e7', 'control', { width: 44, height: 24, background: 'rgb(52,211,153)', radius: 'pill' }],
			['e9', 'text', link],
			['e9', 'control', undefined]
		]);
		// A part cropped at two elements has no one root to compare.
		expect(named(fixedRows(), 'Done ends').style).toBeUndefined();
		const facts = readFileSync(
			join(workspace.root, realPlanFolder, 'part-facts/done-card.md'),
			'utf8'
		);
		expect(facts).toContain(
			'Style, read from the approved design by script and judged by the shared tester:'
		);
		expect(facts).toMatch(
			/\n- this part \(e1\): 426x\d+px, border 1px solid rgb\(178,184,191\), square corners, padding 12px 12px 12px 12px\n/
		);
		expect(facts).toContain(
			'- switch "Show on Home" (e7): 44x24px, background rgb(52,211,153), radius pill\n'
		);
		expect(facts).toContain(
			'- text "Done" (e2): text rgb(0,0,0) 16.4px, font-weight 700, letter-spacing normal, line-height 20px (1.22)\n'
		);
		expect(facts).toContain(
			'Use the --hx-* design token specified for each colour; never write a literal colour.'
		);
	}, 120_000);
});

describe('the picture facts of a build, fixed with the rows', () => {
	afterEach(() => workspace?.remove());

	test('the size the design was measured at and the crop of each part are fixed with the rows', async () => {
		// Run 153: parts were pictured in a 1440x900 page, the design measured at its own size,
		// and no built part was held against its crop.
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		const [card, ends] = [plan.main[1], plan.shared[0]];
		Object.assign(card, { image: 'main-0.png' });
		Object.assign(ends, { image: 'shared-0.png' });
		writeFileSync(join(workspace.root, realPlanFolder, 'main-0.png'), 'the crop of the card');
		writeFileSync(join(workspace.root, realPlanFolder, 'shared-0.png'), 'the crop of the ends');
		Object.assign(plan.main[0], { image: null });
		writeFileSync(join(workspace.root, realPlanFolder, 'artboard-0.png'), 'the whole artboard');
		await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		const fixed = fixedRows();
		// The fixture artboard declares 800x600.
		expect(fixed.viewport).toEqual({ width: 800, height: 600 });
		expect(named(fixed, card.name).picture).toBe('main-0.png');
		expect(named(fixed, ends.name).picture).toBe('shared-0.png');
		// The page has no box of its own: it is held against the artboard where its rows lie, and
		// against the picture of the whole artboard when the plan gives it no image of its own.
		const tree = JSON.parse(
			readFileSync(join(workspace.root, realPlanFolder, 'elements.json'), 'utf8')
		);
		expect(named(fixed, plan.main[0].name)).toMatchObject({
			picture: 'artboard-0.png',
			region: tree[0].rect
		});
	}, 120_000);
});

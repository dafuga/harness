import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { partTesterHash } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import { planLookArtboard } from './partLookFixture';
import {
	itemRowPlan,
	partTesterWorkspace,
	realPlanFiles,
	realPlanFolder
} from './partTesterFixture';

let workspace: ReturnType<typeof partTesterWorkspace>;
const rows = `${realPlanFolder}/part-rows.json`;
const env = () => ({ PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR });
const libs = process.env.LD_LIBRARY_PATH;

describe('fixing the judge of a build', () => {
	afterEach(() => workspace?.remove());

	test('rows are written by script, committed, hashed with the tester, and Chromium is started once', async () => {
		workspace = partTesterWorkspace();
		const { root } = workspace;
		const judge = await fixBuildJudge(root, itemRowPlan(), { ...env(), LD_LIBRARY_PATH: libs });
		expect(judge).toEqual({
			rows,
			hash: await partTesterHash(root, rows),
			out: join(root, '.cache/harness/part-tester/HubListDetailPage/run-fixture'),
			...(libs ? { libs } : {})
		});
		const fixed = JSON.parse(readFileSync(join(root, rows), 'utf8')) as BuildRows;
		expect(fixed.parts.find((part) => part.part === 'Item row')?.rows).toHaveLength(5);
		// This workspace records no approved design: the rows are fixed, the look is not judged.
		expect(fixedRows().look).toContain('No approved design is available for HubListDetailPage');
		expect(JSON.stringify(fixed.parts)).not.toMatch(/"(look|paints|surfaces|struck)"/);
		const log = execFileSync('git', ['log', '-1', '--format=%s', '--', rows], { cwd: root });
		expect(String(log).trim()).toBe('chore: fix the part rows of HubListDetailPage');
		expect(existsSync(judge!.out)).toBe(true);
	}, 120_000);

	test('a "used by" the design does not bear out is fixed with the rows as not required', async () => {
		workspace = partTesterWorkspace();
		const { run } = realPlanFiles();
		const main = run.main.map((part) => ({ ...part, image: null }));
		const plan = { ...itemRowPlan(), main, shared: run.shared };
		await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		const fixed = JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as BuildRows;
		const unshown = fixed.parts.flatMap((part) =>
			'unshown' in part ? [[part.part, part.unshown]] : []
		);
		// The plan names To do list for Text action button; every link of that kind is drawn elsewhere.
		expect(unshown).toEqual([['To do list', ['Text action button']]]);
	}, 120_000);

	test('a plan without a design tree, or a project without the tester, gets no judge', async () => {
		workspace = partTesterWorkspace();
		const { root } = workspace;
		unlinkSync(join(root, realPlanFolder, 'elements.json'));
		expect(await fixBuildJudge(root, itemRowPlan(), env())).toBeUndefined();
		workspace.remove();
		workspace = partTesterWorkspace();
		rmSync(join(workspace.root, 'src'));
		expect(await fixBuildJudge(workspace.root, itemRowPlan(), env())).toBeUndefined();
		expect(existsSync(join(workspace.root, rows))).toBe(false);
	});

	test('a computer that cannot start Chromium stops the build before any paid turn', async () => {
		workspace = partTesterWorkspace();
		const broken = { ...env(), HOME: join(workspace.root, 'no-browsers-here') };
		await expect(fixBuildJudge(workspace.root, itemRowPlan(), broken)).rejects.toThrow(
			'The shared part tester cannot run on this computer.'
		);
	}, 120_000);
});

const fixedRows = () =>
	JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as {
		look?: string;
		phone?: string;
		parts: Record<string, unknown>[];
	};
const named = (fixed: ReturnType<typeof fixedRows>, name: string) =>
	fixed.parts.find((part) => part.part === name)!;

describe('the look facts of a build, read again from the approved artboard', () => {
	afterEach(() => workspace?.remove());

	test('each row, the colours a crop paints, its boxes and its struck texts are written', async () => {
		workspace = partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		const fixed = fixedRows();
		expect(fixed.look).toBeUndefined();
		const card = named(fixed, 'Done card');
		const looks = (card.rows as { id: string; kind: string; look: object }[]).map(
			({ id, kind, look }) => [id, kind, look]
		);
		// A text has its size and its single line; a control the box it draws, whatever its width.
		const one = { struck: false, size: 14, lines: 1 };
		const chip = { width: expect.any(Number), height: 30 };
		expect(looks).toEqual([
			['e2', 'text', { struck: false, size: 16.4, lines: 1 }],
			['e5', 'text', { ...one, struck: true }],
			['e6', 'text', one],
			['e6', 'control', { border: 'dashed', fill: 'none', shape: chip }],
			['e7', 'control', { border: 'none', fill: { hue: 158 }, shape: { width: 44, height: 24 } }],
			['e9', 'text', one],
			['e9', 'control', { border: 'none', fill: 'none' }]
		]);
		expect(card.paints).toMatchObject([{ id: 'e7', hue: 158 }]);
		expect(card.surfaces).toMatchObject([{ id: 'e1', rows: ['e2', 'e5', 'e6', 'e7', 'e9'] }]);
		expect(card.struck).toBeUndefined();
		// Cropped at its two ends: the struck item and the switch lie between them, under neither.
		expect(named(fixed, 'Done ends')).toMatchObject({
			struck: [{ id: 'e5', value: 'Bread' }],
			paints: [{ id: 'e7', hue: 158 }]
		});
		expect(named(fixed, 'Done ends').surfaces).toBeUndefined();
		// The page has no crop: its boxes come from the whole artboard, and it paints nothing.
		expect(named(fixed, 'HubListDetailPage').surfaces).toMatchObject([{ id: 'e1' }]);
		expect(named(fixed, 'HubListDetailPage').paints).toBeUndefined();
	}, 120_000);
});

describe('the phone facts of a build, read from the approved phone artboard', () => {
	afterEach(() => workspace?.remove());

	test('the page gets the rows of the approved phone artboard, and what it leaves out', async () => {
		// Run 114: the page at 390 wide was the desktop layout stacked; no row came from the phone.
		workspace = partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		const fixed = fixedRows();
		const phone = (named(fixed, plan.name) as unknown as BuildRows['parts'][number]).phone!;
		expect(phone).toMatchObject({ width: 390, height: 844 });
		expect(phone.rows.map(({ id, kind, role, value }) => [id, role ?? kind, value])).toEqual([
			['p1', 'text', 'Done'],
			['p2', 'text', 'Bread'],
			['p3', 'text', 'Add'],
			['p4', 'text', 'Add an item'],
			['p5', 'button', 'Back'],
			['p6', 'textbox', 'New item'],
			['p3', 'button', 'Add']
		]);
		// The tab bar under the full-screen page is in the markup and covered: a person never sees it.
		expect(JSON.stringify(phone.rows)).not.toContain('Home');
		// Boxes are the phone artboard's own: the heading above the item, the item above the field.
		const y = (id: string) => phone.rows.find((row) => row.id === id)!.box.y;
		expect(y('p1')).toBeLessThan(y('p2'));
		expect(y('p2')).toBeLessThan(y('p4'));
		// The agent chip, the switch and the footer link of the desktop artboard are not on the phone.
		expect(phone.absent).toEqual(['e6', 'e7', 'e9']);
		expect(fixed.phone).toBeUndefined();
		// Run 122: the section that draws a row is judged on it first; the page names that share.
		const share = { rows: [{ id: 'p1' }, { id: 'p2' }], absent: ['e6', 'e7', 'e9'] };
		expect(named(fixed, 'Done card').phone).toMatchObject({ width: 390, ...share });
		expect(phone).toMatchObject({ shares: [{ part: 'Done card', rows: ['p1', 'p2'] }] });
	}, 120_000);

	test('a design without a phone artboard fixes no phone rows and says why', async () => {
		workspace = partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root, { phone: false });
		await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		const fixed = fixedRows();
		expect(fixed.phone).toBe('the approved design has no phone artboard');
		expect(JSON.stringify(fixed.parts)).not.toContain('"phone"');
		expect(named(fixed, 'Done card').surfaces).toMatchObject([{ id: 'e1' }]);
	}, 120_000);
});

describe('the fact files of a build', () => {
	afterEach(() => workspace?.remove());

	test('the facts of each part are committed with the rows as a file a long brief names', async () => {
		// Run 122: the page's brief passed the task limit, so its facts must also stand in a file.
		workspace = partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		const facts = (name: string) => `${realPlanFolder}/part-facts/${name}.md`;
		const read = (name: string) => readFileSync(join(workspace.root, facts(name)), 'utf8');
		const show = ['show', '--name-only', '--format=', 'HEAD'];
		const commit = String(execFileSync('git', show, { cwd: workspace.root }))
			.trim()
			.split('\n');
		const parts = ['done-card', 'done-ends', 'hublistdetailpage'].map(facts);
		expect(commit).toEqual([...parts, rows].sort());
		const page = read('hublistdetailpage');
		expect(page).toMatch(/- e5 text "Bread"[^]*- text "Bread" \(e5\): struck through/);
		expect(page).toContain('- text "Bread" (p2) at ');
		expect(page).toContain('- switch "Show on Home" (e7)');
		expect(read('done-ends')).toContain('- text "Bread" (e5): struck through');
		expect(read('done-ends')).not.toContain('At 390px wide');
	}, 120_000);
});

describe('the guard of the look facts', () => {
	afterEach(() => workspace?.remove());

	test('a plan element the artboard no longer draws at the same place stops the reading', async () => {
		workspace = partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		const tree = join(workspace.root, realPlanFolder, 'elements.json');
		const elements = JSON.parse(readFileSync(tree, 'utf8')) as { rect: { x: number } }[];
		elements[1].rect.x += 1;
		writeFileSync(tree, JSON.stringify(elements));
		const judge = await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		// Absence is not failure: the judge is fixed all the same, and says why it reads no look.
		expect(judge?.rows).toBe(rows);
		const fixed = fixedRows();
		expect(fixed.look).toMatch(
			/^e2 is at \d+,\d+ \d+x\d+ in the plan and at \d+,\d+ \d+x\d+ in the approved artboard as it renders now$/
		);
		expect(named(fixed, 'Done card').rows).toHaveLength(7);
		expect(JSON.stringify(fixed.parts)).not.toMatch(/"(look|paints|surfaces|struck)"/);
	}, 120_000);
});

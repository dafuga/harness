import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { planLookArtboard } from './partLookFixture';
import { partTesterWorkspace, realPlanFolder } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
const rows = `${realPlanFolder}/part-rows.json`;
const env = () => ({ PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR });
const libs = process.env.LD_LIBRARY_PATH;
const fixedRows = () =>
	JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as {
		look?: string;
		viewport?: object;
		parts: (Record<'picture' | 'unpictured', string | undefined> & {
			part: string;
			region?: object;
			rows: { id: string; look?: object }[];
		})[];
	};
const named = (fixed: ReturnType<typeof fixedRows>, name: string) =>
	fixed.parts.find((part) => part.part === name)!;

describe('the guard of the look facts', () => {
	afterEach(() => workspace?.remove());

	test('a plan element the artboard draws elsewhere costs its own look, not the whole reading', async () => {
		// Run 132 (Reminders, plan WL11T6): 5 of 181 elements moved and no part was judged on a look.
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		const tree = join(workspace.root, realPlanFolder, 'elements.json');
		const elements = JSON.parse(readFileSync(tree, 'utf8')) as { rect: { x: number } }[];
		elements[1].rect.x += 1;
		writeFileSync(tree, JSON.stringify(elements));
		const judge = await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		// Absence is not failure: the judge is fixed all the same, and each part says what it lacks.
		expect(judge?.rows).toBe(rows);
		const fixed = fixedRows();
		const why =
			/^e2 is at \d+,\d+ \d+x\d+ in the plan and at \d+,\d+ \d+x\d+ in the approved artboard as it renders now$/;
		expect(fixed.look).toBeUndefined();
		expect(fixed).toMatchObject({ moved: [{ id: 'e2', plan: elements[1].rect }] });
		// The card is cropped at e1: only its heading row loses its look, and the card says so.
		const card = named(fixed, 'Done card');
		const looked = card.rows.filter((row) => row.look).map((row) => row.id);
		expect(card.rows).toHaveLength(7);
		expect(looked).toHaveLength(6);
		expect(looked).not.toContain('e2');
		expect(card).toMatchObject({
			surfaces: [{ id: 'e1' }],
			unread: { ids: ['e2'], why: expect.stringMatching(why) }
		});
		expect(JSON.stringify(card)).not.toContain('"crop"');
		// The ends are cropped at e2 itself: no fact of that crop is kept, and the part says why.
		const ends = named(fixed, 'Done ends');
		expect(ends).toMatchObject({ unread: { ids: ['e2'], crop: true } });
		const crop = /^(icons|paints|surfaces|struck)$/;
		expect(Object.keys(ends).filter((key) => crop.test(key))).toEqual([]);
	}, 120_000);

	test('the size the design was measured at and the crop of each part are fixed with the rows', async () => {
		// Run 153: parts were pictured in a 1440x900 page, the design measured at its own size,
		// and no built part was held against its crop.
		workspace = await partTesterWorkspace();
		const plan = await planLookArtboard(workspace.root);
		const [card, ends] = [plan.main[1], plan.shared[0]];
		Object.assign(card, { image: 'main-0.png' });
		Object.assign(ends, { image: 'shared-0.png' });
		writeFileSync(join(workspace.root, realPlanFolder, 'main-0.png'), 'the crop of the card');
		await fixBuildJudge(workspace.root, plan, { ...env(), LD_LIBRARY_PATH: libs });
		const fixed = fixedRows();
		// The fixture artboard declares 800x600.
		expect(fixed.viewport).toEqual({ width: 800, height: 600 });
		expect(named(fixed, card.name).picture).toBe('main-0.png');
		// A part without a held picture is marked: unproven, it can never pass.
		expect(named(fixed, ends.name)).toMatchObject({
			unpictured: 'the plan folder does not hold shared-0.png'
		});
		expect(named(fixed, ends.name).picture).toBeUndefined();
		// The page has no box of its own: it is held against the artboard where its rows lie.
		const tree = JSON.parse(
			readFileSync(join(workspace.root, realPlanFolder, 'elements.json'), 'utf8')
		);
		expect(named(fixed, plan.main[0].name)).toMatchObject({
			unpictured: 'the plan names no design crop for this part',
			region: tree[0].rect
		});
	}, 120_000);
});

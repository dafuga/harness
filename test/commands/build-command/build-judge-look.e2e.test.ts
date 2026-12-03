import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { lookArtboard, planLookArtboard, savePlanRender } from './partLookFixture';
import { partTesterWorkspace, realPlanFolder } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
const rows = `${realPlanFolder}/part-rows.json`;
const env = () => ({ PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR });
const libs = process.env.LD_LIBRARY_PATH;
const fixedRows = () =>
	JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as {
		look?: string;
		moved?: object[];
		parts: { part: string; box?: { x: number }; rows: { id: string; look?: object }[] }[];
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
		elements[1].rect.x += 1;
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
	}, 120_000);
});

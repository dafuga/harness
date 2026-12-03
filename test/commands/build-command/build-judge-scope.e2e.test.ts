import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import type { PublishedPlan } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { planLookArtboard } from './partLookFixture';
import { partTesterWorkspace, realPlanFolder } from './partTesterFixture';
import { chipSheet, themeWithTokens } from './partTokenFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let plan: PublishedPlan;
const rows = `${realPlanFolder}/part-rows.json`;
const { PATH, HOME, TMPDIR, LD_LIBRARY_PATH } = process.env;
const fix = (parts?: string[]) =>
	fixBuildJudge(workspace.root, plan, { PATH, HOME, TMPDIR, LD_LIBRARY_PATH }, { parts });
const moved =
	/e2 is at \d+,\d+ \d+x\d+ in the plan and at \d+,\d+ \d+x\d+ in the approved artboard as it renders now/;

/*
 * Plan run-jx0Bhw (HubScheduledDialog): one text box of the Paused badge had moved, and the build
 * of the Count badge, which draws none of it, was refused with the whole page. Here the heading
 * (e2) of the chip's card has moved: the card and the page draw it, the Schedule chip does not.
 */
beforeAll(async () => {
	workspace = await partTesterWorkspace();
	plan = await planLookArtboard(
		workspace.root,
		{ phone: false, theme: themeWithTokens },
		chipSheet
	);
	const tree = join(workspace.root, realPlanFolder, 'elements.json');
	const elements = JSON.parse(readFileSync(tree, 'utf8')) as { rect: { x: number } }[];
	elements[1].rect.x += 1;
	writeFileSync(tree, JSON.stringify(elements));
}, 120_000);
afterAll(() => workspace?.remove());

describe('the contract gates of a build of selected parts', () => {
	test('every part is gated without a selection, and a selected part with what it uses', async () => {
		const unread = "The design's look could not be read for";
		await expect(fix()).rejects.toThrow(`${unread} 2 of 3 parts of HubListDetailPage`);
		// The card is the part with the defect; the page is built from it.
		await expect(fix(['Chip card', 'Schedule chip'])).rejects.toThrow(
			new RegExp(`^${unread} 1 of 2 parts of HubListDetailPage \\(Chip card\\): ${moved.source}\\.`)
		);
		await expect(fix(['HubListDetailPage'])).rejects.toThrow(
			`${unread} 2 of 3 parts of HubListDetailPage (HubListDetailPage, Chip card)`
		);
	}, 120_000);

	test('a defect in a part that is neither selected nor used does not stop the build, and is noted', async () => {
		const judge = await fix(['Schedule chip']);
		expect(judge?.rows).toBe(rows);
		// Nobody reads the run as a clean page: the receipt says what was left out, and why.
		expect(judge?.notes).toHaveLength(1);
		expect(judge?.notes?.[0]).toMatch(
			new RegExp(
				`^look: not built in this run and not buildable until fixed: HubListDetailPage, Chip card: ${moved.source}$`
			)
		);
		// The rows are fixed for every part, the unread marks of the parts left out included.
		const fixed = JSON.parse(readFileSync(join(workspace.root, rows), 'utf8')) as {
			parts: { part: string; unread?: object; colours?: object[] }[];
		};
		const marks = fixed.parts.map((part) => [part.part, Boolean(part.unread)]);
		expect(marks).toEqual([
			['HubListDetailPage', true],
			['Chip card', true],
			['Schedule chip', false]
		]);
	}, 120_000);
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { proofBadge, proofStem } from './partPictureFixture';
import { fixtureCheckArgv, partTesterWorkspace } from './partTesterFixture';
import {
	dialogArtboard,
	earlierBoard,
	plainArtboard,
	planWordBadge,
	word
} from './partTextModeFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** The fixture badge judged against the crop planned last; `wrong` asks for a wrong build. */
async function judged(wrong = '') {
	const argv = fixtureCheckArgv(out, proofBadge, proofStem, { count: word, wrong });
	const exit = await partTesterCheck(argv, workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${proofStem}.json`), 'utf8')) as PartReport;
	return { exit, failures: report.failures, picture: report.picture };
}

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
});
afterAll(() => workspace?.remove());

describe('a built part against a design crop, whatever layer the design drew it on', () => {
	test('a part cut from a dialog on its own layer passes when built as the design draws it', async () => {
		// dcnuc3, 4 Dec: the dialog's text was gray in the crop and had LCD edges in the built
		// picture, so parts built exactly as designed failed 15-47% unmatched and 20% heavier.
		await planWordBadge(workspace.root, dialogArtboard);
		const faithful = await judged();
		expect(faithful.failures).toEqual([]);
		expect(faithful.exit).toBe(0);
		expect(faithful.picture!.difference).toBeLessThan(0.03);
		// Equal ink is what Linux draws once LCD text is off. macOS draws the layer's text heavier
		// (137.5 against 156.1 on the primary Mac, cause not established): there the tester's own
		// 15% bound is asserted, as the verdict above already holds it.
		const { seen, design } = faithful.picture!;
		if (process.platform === 'linux') expect(seen.ink).toBeCloseTo(design.ink, 0);
		else expect(Math.abs(seen.ink - design.ink) / design.ink).toBeLessThan(0.15);
		const dark = await judged('dark');
		expect(dark.exit).toBe(1);
		expect(dark.failures.every((failure) => failure.check === 'picture')).toBe(true);
	}, 240_000);

	test('a part cut from the plain page passes too, pictured in the same text mode', async () => {
		await planWordBadge(workspace.root, plainArtboard);
		const faithful = await judged();
		expect(faithful).toMatchObject({ exit: 0, failures: [] });
		expect(faithful.picture!.difference).toBeLessThan(0.03);
	}, 180_000);

	test('a crop stored by an earlier plan is still matched, without a new crop', async () => {
		// Plans published before the text mode was fixed hold LCD text where Linux drew it.
		await planWordBadge(workspace.root, plainArtboard, earlierBoard);
		const faithful = await judged();
		expect(faithful).toMatchObject({ exit: 0, failures: [] });
		expect(faithful.picture!.difference).toBeLessThan(0.03);
	}, 180_000);
});

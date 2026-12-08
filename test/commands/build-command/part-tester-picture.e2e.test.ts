import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { planProofBadge, proofBadge, proofRow, proofStem, proofTab } from './partPictureFixture';
import { fixtureCheckArgv, partTesterWorkspace, realPlanFolder } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;

/** The fixture badge judged against its design crop; `wrong` asks for a build that looks wrong. */
async function judged(wrong = '', more: string[] = []) {
	const argv = fixtureCheckArgv(out, proofBadge, proofStem, { count: '6', wrong });
	const exit = await partTesterCheck([...argv, ...more], workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${proofStem}.json`), 'utf8')) as PartReport;
	return {
		exit,
		report,
		failures: report.failures,
		shots: report.screenshots.map((s) => basename(s))
	};
}

/** One failure of the picture proof, as the worker reads it. */
const picture = (expected: unknown, seen: string) =>
	expect.objectContaining({ check: 'picture', row: 'proof-badge.png', expected, seen });
const asDrawn = 'as the design crop draws it';

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	await planProofBadge(workspace.root);
});
afterAll(() => workspace?.remove());

describe('a built part against its design crop, at the size the design was measured at', () => {
	test('a badge built as the crop draws it passes, pictured alone at the crop size', async () => {
		// Run 153: every part was rendered in a 1440x900 page and no crop was held against it.
		const faithful = await judged();
		expect(faithful).toMatchObject({ exit: 0, failures: [] });
		expect(faithful.shots).toEqual([
			'proof-badge.example-800x600.png',
			'proof-badge.swap-800x600.png',
			'proof-badge.built-36x30.png'
		]);
		expect(existsSync(join(out, 'proof-badge.built-36x30.png'))).toBe(true);
		const { design, seen, difference } = faithful.report.picture!;
		const drawn = {
			...{ width: 28, height: 22, background: [246, 231, 180], filled: true },
			frame: { sides: ['top', 'right', 'bottom', 'left'], colour: [226, 194, 98], corners: 'pill' }
		};
		expect(design).toMatchObject({ ...drawn, outside: [224, 230, 239] });
		expect(seen).toMatchObject({ ...drawn, outside: [224, 230, 239] });
		expect(seen.ink).toBeCloseTo(design.ink, 0);
		expect(difference).toBeLessThan(0.03);
	}, 180_000);

	test('a dark fill where the design is light cannot pass', async () => {
		// Run 153: the count badge and the Schedule button were dark brown, the design light yellow.
		const dark = await judged('dark');
		expect(dark.exit).toBe(1);
		expect(dark.failures).toContainEqual(
			picture(
				`background rgb(246,231,180) (light yellow) behind the content, ${asDrawn}`,
				'background rgb(117,82,0) (dark brown)'
			)
		);
		expect(dark.failures).toContainEqual(
			picture(
				expect.stringMatching(/^rgb\(246,231,180\) \(light yellow\) over \d\d% of the part/),
				'that colour over 0% of the built part; the built part is mostly rgb(117,82,0) (dark brown)'
			)
		);
		expect(dark.failures.every((failure) => failure.check === 'picture')).toBe(true);
	}, 180_000);
});

describe("a built part whose frame or size is not its design crop's", () => {
	test('a part without the border or the round corners of its crop cannot pass', async () => {
		// Run 153: the row cards had no frame and "Paused" was no pill.
		const bare = await judged('bare');
		expect(bare.exit).toBe(1);
		expect(bare.failures).toContainEqual(
			picture(`a border rgb(226,194,98) (yellow) on all four sides, ${asDrawn}`, 'no border line')
		);
		const square = await judged('square');
		expect(square.exit).toBe(1);
		expect(square.failures).toContainEqual(
			picture(`pill corners (radius about 11px), ${asDrawn}`, 'square corners (radius about 0px)')
		);
	}, 240_000);

	test('a part of another size than its crop cannot pass', async () => {
		const big = await judged('big');
		expect(big.exit).toBe(1);
		expect(big.failures[0]).toEqual(
			picture(
				'the part 28x22 px, the size the design crop draws it (each side within 2px or 4%)',
				'36x30 px; these sizes are the part alone: each picture also shows room around it (4px on every side of it), so a picture file is larger than its part by that room'
			)
		);
		expect(big.failures[0].viewport).toBe('800x600');
	}, 180_000);

	test('a crop the fixed rows name must be there; by hand a missing one is no failure', async () => {
		const rows = join(workspace.root, realPlanFolder, 'part-rows.json');
		const fixed = JSON.parse(readFileSync(rows, 'utf8')) as { parts: object[] };
		const named = { ...fixed, parts: [{ ...fixed.parts[0], picture: 'gone.png' }] };
		writeFileSync(rows, JSON.stringify(named));
		const gone = await judged();
		writeFileSync(rows, JSON.stringify(fixed));
		expect(gone.exit).toBe(1);
		expect(gone.failures).toHaveLength(1);
		expect(gone.failures[0]).toMatchObject({ check: 'picture', row: 'gone.png' });
		expect(gone.failures[0].seen).toMatch(
			/^no design picture to prove this part against: gone\.png: ENOENT/
		);
		const argv = fixtureCheckArgv(out, proofBadge, 'no-crop', { count: '6', wrong: 'dark' });
		expect(await partTesterCheck(argv, workspace.root)).toBe(0);
		const tried = JSON.parse(readFileSync(join(out, 'no-crop.json'), 'utf8')) as PartReport;
		expect(tried.picture).toBeUndefined();
	}, 180_000);
});

/** A container fixture judged against its own design crop, with the props given. */
async function container(part: string[], stem: string, props: object = {}) {
	const exit = await partTesterCheck(fixtureCheckArgv(out, part, stem, props), workspace.root);
	const report = JSON.parse(readFileSync(join(out, `${stem}.json`), 'utf8')) as PartReport;
	return { exit, failures: report.failures, picture: report.picture };
}

describe('a container part against its design crop, with what it is passed at the design size', () => {
	test('a container the design draws another part in is pictured with that place filled', async () => {
		// Run 6y3r76: Form field list was pictured with its Area selector slot empty, too short.
		const tab = await container(proofTab, 'proof-tab');
		expect(tab).toMatchObject({ exit: 0, failures: [] });
		expect(tab.picture?.seen).toMatchObject({ width: 52, height: 38 });
		const tall = await container(proofTab, 'proof-tab-tall', { tall: true });
		expect(tall.exit).toBe(1);
		expect(tall.failures[0]).toMatchObject({
			check: 'picture',
			seen: expect.stringMatching(/^52x54 px; these sizes are the part alone: each picture /)
		});
	}, 180_000);

	test('a frame cropped at the whole of the part built on it is pictured at that size', async () => {
		// Run 6y3r76: Labeled form row was pictured 422x9, with nothing in `children`, not 422x62.
		const row = await container(proofRow, 'proof-row');
		expect(row).toMatchObject({ exit: 0, failures: [] });
		expect(row.picture?.seen).toMatchObject({ width: 28, height: 22 });
		// A frame's own padding and border lie inside that box: what it is passed is the rest.
		const padded = await container(proofRow, 'proof-row-padded', { padded: true });
		expect(padded).toMatchObject({ exit: 0, failures: [] });
		expect(padded.picture?.seen).toMatchObject({ width: 28, height: 22 });
		// A shrink-wrapped inline-flex frame with horizontal padding must not collapse to its padding.
		const inline = await container(proofRow, 'proof-row-inline', { inline: true });
		expect(inline).toMatchObject({ exit: 0, failures: [] });
		expect(inline.picture?.seen).toMatchObject({ width: 28, height: 22 });
	}, 180_000);
});

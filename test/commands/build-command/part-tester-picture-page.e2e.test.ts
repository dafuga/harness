import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { fixBuildJudge } from '../../../src/commands/development-tooling/build-command/buildJudge';
import { partTesterCheck } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterCheck';
import { partTesterHash } from '../../../src/commands/development-tooling/build-command/part-tester/partTesterHash';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import {
	planProofBadge,
	proofArtboard,
	proofBadge,
	proofPage,
	proofStem,
	saveProofRender
} from './partPictureFixture';
import { groundPage, groundSheet, groundTexts } from './partGroundFixture';
import { planLookArtboard } from './partLookFixture';
import { fixtureCheckArgv, partTesterWorkspace, realPlanFolder } from './partTesterFixture';

let workspace: Awaited<ReturnType<typeof partTesterWorkspace>>;
let out: string;
const rows = `${realPlanFolder}/part-rows.json`;
const plan = (file: string) => join(workspace.root, realPlanFolder, file);
const picture = { check: 'picture', viewport: '800x600' };

/** A fixture part judged against its design picture; `more` are further check arguments. */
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
const badge = (more: string[] = []) => judged(proofBadge, proofStem, { count: '6' }, more);
const page = (wrong = '') =>
	judged(proofPage, 'proof-page', { title: 'Scheduled tasks', note: '6 upcoming', wrong });

beforeAll(async () => {
	workspace = await partTesterWorkspace();
	out = join(workspace.root, '.cache/out');
	await planProofBadge(workspace.root);
});
afterAll(() => workspace?.remove());

describe('the page against the artboard, inside the region the page itself draws', () => {
	test('a dialog page as its design draws it passes over another app behind it', async () => {
		// Run 153: the artboard draws the app behind the dialog; the built page draws the dialog.
		const faithful = await page();
		expect(faithful).toMatchObject({ exit: 0, failures: [] });
		expect(faithful.shots).toContain('proof-page.built-800x600.png');
		const { design, seen } = faithful.report.picture!;
		const dialog = { width: 300, height: 600, background: [250, 252, 254] };
		expect(design).toMatchObject({
			...dialog,
			frame: { sides: ['left'], colour: [207, 214, 224] }
		});
		expect(seen).toMatchObject({ ...dialog, frame: { sides: ['left'], colour: [207, 214, 224] } });
	}, 180_000);

	test('a dialog page of another colour than its design cannot pass', async () => {
		const dim = await page('dim');
		expect(dim.exit).toBe(1);
		expect(dim.failures).toContainEqual({
			...{ ...picture, row: 'artboard-0.png' },
			expected:
				'background rgb(250,252,254) (white) behind the content, as the design crop draws it',
			seen: 'background rgb(227,230,234) (light grey)'
		});
	}, 180_000);
});

describe('a part that cannot be proven against a design picture', () => {
	const unproven =
		'a design picture of this part, its crop in the plan folder, to prove the built part against; without one that is a plan/contract defect the worker cannot fix: re-plan the page';
	const fixed = () =>
		JSON.parse(readFileSync(plan('part-rows.json'), 'utf8')) as { parts: object[] };
	const refix = (rest: object, change: object) =>
		writeFileSync(plan('part-rows.json'), JSON.stringify({ ...rest, parts: [change] }));

	test('a part the build fixed no picture for never passes, however it is built', async () => {
		// Run 153: "not judged" was a note, and 12 of 14 parts passed without proof.
		const before = fixed();
		const none = 'the plan names no design crop for this part';
		refix(before, { ...before.parts[0], unpictured: none });
		const bare = await badge();
		writeFileSync(plan('part-rows.json'), JSON.stringify(before));
		expect(bare.exit).toBe(1);
		const seen = `no design picture to prove this part against: ${none}`;
		expect(bare.failures).toEqual([{ ...picture, row: 'Proof badge', expected: unproven, seen }]);
	}, 180_000);

	test('a crop changed after the build fixed it is not the one the tester was fixed with', async () => {
		const before = fixed();
		refix(before, { ...before.parts[0], picture: 'proof-badge.png' });
		const hash = await partTesterHash(workspace.root, rows);
		expect((await badge(['--hash', hash])).exit).toBe(0);
		const crop = readFileSync(plan('proof-badge.png'));
		writeFileSync(plan('proof-badge.png'), readFileSync(plan('artboard-0.png')));
		expect(await partTesterHash(workspace.root, rows)).not.toBe(hash);
		const argv = fixtureCheckArgv(out, proofBadge, 'changed', { count: '6' });
		expect(await partTesterCheck([...argv, '--hash', hash], workspace.root)).toBe(1);
		writeFileSync(plan('proof-badge.png'), crop);
		writeFileSync(plan('part-rows.json'), JSON.stringify(before));
	}, 180_000);

	test("a crop this computer renders otherwise fails as the plan's defect, not the part's", async () => {
		// A plan made on a computer with other fonts: its crops match no part built here.
		saveProofRender(workspace.root);
		const same = await badge();
		expect(same).toMatchObject({ exit: 0, failures: [] });
		expect(same.shots).toContain('proof-badge.design-36x30.png');
		saveProofRender(workspace.root, proofArtboard.replace('font: 600 12px/1', 'font: 400 16px/1'));
		const drifted = await badge();
		expect(drifted.exit).toBe(1);
		expect(drifted.failures).toHaveLength(1);
		expect(drifted.failures[0]).toMatchObject({ ...picture, row: 'proof-badge.png' });
		expect(drifted.failures[0].expected).toBe(
			"the design crop proof-badge.png as this computer renders the plan's saved artboard at 800x600; when it is not, that is a plan/host defect the worker cannot fix: re-plan the page on this computer"
		);
		expect(drifted.failures[0].seen).toMatch(
			/^the design crop does not match how this computer renders the design \(fonts differ\?\): the crop has /
		);
		expect(drifted.report.picture).toBeUndefined();
	}, 240_000);
});

describe('the page against the approved phone artboard, as it is painted', () => {
	let phoned: Awaited<ReturnType<typeof partTesterWorkspace>>;
	const { PATH, HOME, TMPDIR, LD_LIBRARY_PATH } = process.env;

	/** The page judged on the rows the contract stage fixed; its desktop crop here is a dot. */
	async function painted(stem: string, wrong = '') {
		const folder = join(phoned.root, '.cache/out');
		const argv = fixtureCheckArgv(folder, groundPage, stem, { ...groundTexts, wrong });
		await partTesterCheck(argv, phoned.root);
		const report = JSON.parse(readFileSync(join(folder, `${stem}.json`), 'utf8')) as PartReport;
		return report.failures.filter((failure) => failure.check !== 'picture');
	}

	beforeAll(async () => {
		phoned = await partTesterWorkspace();
		const planned = await planLookArtboard(phoned.root, { phone: true }, groundSheet);
		await fixBuildJudge(phoned.root, planned, { PATH, HOME, TMPDIR, LD_LIBRARY_PATH });
	}, 240_000);
	afterAll(() => phoned?.remove());

	test('a page painted as its phone design is passes there', async () => {
		expect(await painted('ground')).toEqual([]);
	}, 180_000);

	test("a page painting the card's colour behind everything on the phone cannot pass", async () => {
		// Daniel, 4 December: the Home phone page passed with the wrong background.
		expect(await painted('ground-surface', 'surface')).toContainEqual(
			expect.objectContaining({
				...{ check: 'phone', viewport: '390x844' },
				expected: expect.stringContaining('background rgb(242,239,227)')
			})
		);
	}, 180_000);
});

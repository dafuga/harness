import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { rejudgeBundles } from '../../../src/commands/development-tooling/build-command/eyeRejudge';
import { eyeReviewLine } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeLines';
import type {
	EyePair,
	EyeReviewer
} from '../../../src/commands/development-tooling/build-command/part-tester/partEyeReview.types';
import { eyeTier } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeTier';
import type { RowFailure } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { syntheticPng } from '../../support/syntheticPng';
import { withTempDir } from '../../support/temporary';
import { failed, pictured, real, strictRows, tierOne, tooStrict } from './partEyeFixture';

/*
 * The Vault request details (VaultRequestReviewDialog main-0) cut down: a desktop section whose
 * failed rows include order rows measured at the phone size. The desktop pair cannot show them;
 * the phone design crop beside the phone built picture can.
 */
const onPhone = (check: RowFailure['check'], row = 'p3>p16'): RowFailure => ({
	...failed(check, row),
	viewport: '390x1200'
});
const phoneRows = () => [onPhone('order'), onPhone('order', 'p4>p16')];
const shots = ['main-0.example-1440x1240.png', 'main-0.phone-390x1200.png'];
/** The phone pair is told apart from the desktop one by its size. */
const phoneDesign = syntheticPng(330, 360);
const phoneBuilt = syntheticPng(320, 330);

/** A fake reviewer with one scripted reply for each review in turn. */
function sequenced(...replies: unknown[]) {
	const calls: EyePair[] = [];
	const reviewer: EyeReviewer = {
		...{ model: 'claude-sonnet-5-5', effort: 'high' },
		review: async (pair) => {
			calls.push(pair);
			return { data: replies[calls.length - 1], costUsd: 0.01, seconds: 40.1, thoughtTokens: 8000 };
		}
	};
	return { reviewer, calls };
}

async function phonePair(folder: string) {
	const phone = {
		design: join(folder, 'phone-design.png'),
		built: join(folder, 'phone-built.png')
	};
	await writeFile(phone.design, phoneDesign);
	await writeFile(phone.built, phoneBuilt);
	return phone;
}

const judged = (rows: RowFailure[], ...replies: unknown[]) =>
	withTempDir('part-eye-phone-', async (folder) => {
		const report = await pictured(folder, { ...tierOne(rows), screenshots: shots });
		const { reviewer, calls } = sequenced(...replies);
		const phone = await phonePair(folder);
		const outcome = await eyeTier(report, { reviewer: () => reviewer, phone });
		return { report, outcome, calls };
	});

describe('phone rows judged on the phone pictures', () => {
	test('phone rows alone are reviewed once, on the phone design crop and phone built picture', async () => {
		const { report, outcome, calls } = await judged(phoneRows(), tooStrict);
		expect([outcome, calls.length]).toEqual(['too-strict', 1]);
		expect(calls[0].design.equals(phoneDesign)).toBe(true);
		expect(calls[0].built.equals(phoneBuilt)).toBe(true);
		expect(report).toMatchObject({ verdict: 'pass', failures: [], tolerated: phoneRows() });
		expect(eyeReviewLine(report.eyeReview!)).toContain('phone pictures');
	});

	test('desktop and phone rows: each set is reviewed on its own pair', async () => {
		const rows = [...strictRows(), ...phoneRows()];
		const { report, outcome, calls } = await judged(rows, tooStrict, real());
		expect([outcome, calls.length]).toEqual(['real', 2]);
		expect(calls[0].design.equals(phoneDesign)).toBe(false);
		expect(calls[1].design.equals(phoneDesign)).toBe(true);
		expect(calls.map((pair) => pair.rows)).toEqual([strictRows(), phoneRows()]);
		expect(report.failures).toEqual(phoneRows());
		expect(report.tolerated).toEqual(strictRows());
		expect(report.eyeReview?.reason).toMatch(/^At phone size: The header text/);
		expect(report.eyeReview?.costUsd).toBeCloseTo(0.02);
		// What both reviews took is added up like their costs.
		expect(report.eyeReview).toMatchObject({ seconds: 80.2, thoughtTokens: 16000 });
	});

	test('a real desktop pair keeps the desktop rows and the phone rows the eye passed go', async () => {
		const rows = [...strictRows(), ...phoneRows()];
		const { report, outcome } = await judged(rows, real(), tooStrict);
		expect(outcome).toBe('real');
		expect(report.failures).toEqual(strictRows());
		expect(report.tolerated).toEqual(phoneRows());
		expect(report.eyeReview?.reason).toMatch(/^The header text/);
	});

	test('both pairs too strict: the part passes', async () => {
		const rows = [...strictRows(), ...phoneRows()];
		const { report, outcome, calls } = await judged(rows, tooStrict, tooStrict);
		expect([outcome, calls.length, report.verdict]).toEqual(['too-strict', 2, 'pass']);
		expect(report.tolerated).toEqual(rows);
	});

	test('a phone pair that cannot be read: the review does not run and the fail stands', () =>
		withTempDir('part-eye-phone-gone-', async (folder) => {
			const report = await pictured(folder, { ...tierOne(phoneRows()), screenshots: shots });
			const { reviewer, calls } = sequenced(tooStrict);
			const phone = { design: join(folder, 'gone.png'), built: join(folder, 'gone-too.png') };
			const outcome = await eyeTier(report, { reviewer: () => reviewer, phone });
			expect([outcome, calls.length, report.verdict]).toEqual(['not-run', 0, 'fail']);
			expect(report.notes).toEqual([expect.stringMatching(/^eye review did not run: .*phone/)]);
		}));

	test('a slot row is never excused, phone pictures or not', async () => {
		const rows = [...phoneRows(), { ...failed('slot', 'slot:dialog-body') }];
		const { outcome, calls } = await judged(rows, tooStrict);
		expect([outcome, calls.length]).toEqual(['unexcused', 0]);
	});
});

describe('a re-judge of a bundle with phone rows', () => {
	const bundle = async (root: string, phone: boolean) => {
		const folder = join(root, 'VaultRequestReviewDialog__main-0');
		await mkdir(folder, { recursive: true });
		await writeFile(join(folder, 'design.png'), syntheticPng(42, 21));
		await writeFile(join(folder, 'built.png'), syntheticPng(40, 20));
		if (phone) await phonePair(folder);
		const report = { ...tierOne(phoneRows()), part: 'Request details', screenshots: shots };
		await writeFile(join(folder, 'verdict.json'), JSON.stringify(report));
		return folder;
	};

	test('the bundle phone pictures are judged', () =>
		withTempDir('eye-rejudge-phone-pair-', async (root) => {
			const { reviewer, calls } = sequenced(real());
			const [row] = await rejudgeBundles([await bundle(root, true)], { reviewer: () => reviewer });
			expect([row.outcome, calls.length]).toEqual(['real', 1]);
			expect(calls[0].design.equals(phoneDesign)).toBe(true);
			expect(row.real).toEqual(phoneRows());
		}));

	test('without them the bundle is not reviewable, and the reason says what is missing', () =>
		withTempDir('eye-rejudge-phone-none-', async (root) => {
			const { reviewer, calls } = sequenced(tooStrict);
			const [row] = await rejudgeBundles([await bundle(root, false)], { reviewer: () => reviewer });
			expect([row.outcome, calls.length]).toEqual(['not-reviewable', 0]);
			expect(row.reason).toBe(
				'2 order rows at 390x1200 are not in the desktop pictures, and the bundle has no phone pictures (phone-design.png, phone-built.png) to judge them by'
			);
		}));
});

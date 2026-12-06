import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { rejudgeBundles } from '../../../src/commands/development-tooling/build-command/eyeRejudge';
import { eyeReviewKey } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeCache';
import { eyeReviewLine } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeLines';
import { eyeReviewerFrom } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeMock';
import { eyeTier } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeTier';
import type { PartReport } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';
import { withTempDir } from '../../support/temporary';
import { pictured, tierOne } from './partEyeFixture';
import { built, card, cardRoom, cardSlots, containerPair } from './partEyeSlotFixture';
import { containerReport, designed, looking, pixel, shellPicture } from './partEyeSlotFixture';
import { shellPictured, shellReport, slot } from './partEyeSlotFixture';
import { tones } from './partPictureDraw';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

/** The sidebar's tier-1 fail with this picture pair, judged by the fake reviewer that looks. */
const looked = (
	pair: Buffer[],
	report = shellReport(),
	box?: { x: number; y: number; width: number; height: number }
) =>
	withTempDir('part-eye-slot-', async (folder) => {
		const { reviewer, calls } = looking();
		const outcome = await eyeTier(await shellPictured(folder, report, pair, box), {
			reviewer: () => reviewer
		});
		return { report, outcome, calls };
	});

/** Run the model reviewer (mocked) on a report and return the prompt and pictures it received. */
const told = (report: PartReport, pair: Buffer[] = [designed(), built()]) =>
	withTempDir('part-eye-told-', async (folder) => {
		runner.call.mockReset();
		runner.call.mockResolvedValue({ model: 'claude-haiku-5-5', costUsd: 0.01, data: {} });
		const reviewer = () => eyeReviewerFrom({ model: 'haiku' }, {}, folder);
		await eyeTier(await shellPictured(folder, report, pair), { reviewer });
		return runner.call.mock.calls[0][1] as { prompt: string; images: Buffer[] };
	});

describe('a layout with a slot under the eye review', () => {
	test('stand-ins that differ only inside the slot look the same: the part passes', async () => {
		// Item 4gb3aq: "page content" large and grey in the crop, "page-content" small in the build.
		const { report, outcome } = await looked([designed(), built()]);
		expect(outcome).toBe('too-strict');
		expect(report).toMatchObject({ verdict: 'pass', failures: [] });
		expect(report.eyeReview).toMatchObject({ verdict: 'too-strict', slot: 'page-content' });
		expect(eyeReviewLine(report.eyeReview!)).toContain('high, page-content slot covered)');
	});

	test('a real difference outside the slot is still REAL', async () => {
		const { report, outcome } = await looked([designed(), built({ mark: tones.dark })]);
		expect(outcome).toBe('real');
		expect(report).toMatchObject({ verdict: 'fail', failures: shellReport().failures });
	});

	test('the slot is covered alike in both pictures and nothing else is touched', async () => {
		const { calls } = await looked([designed(), built()]);
		const [{ design, built: shown }] = calls;
		const inside = [
			...[pixel(design, 60, 0), pixel(design, 75, 15), pixel(design, 199, 79)],
			...[pixel(shown, 60, 0), pixel(shown, 75, 15), pixel(shown, 199, 79)]
		];
		expect(new Set(inside.map(String)).size).toBe(1);
		for (const picture of [design, shown]) {
			expect(pixel(picture, 6, 6)).toEqual(tones.soft);
			expect(pixel(picture, 59, 40)).toEqual(tones.page);
			expect([picture.readUInt32BE(16), picture.readUInt32BE(20)]).toEqual([200, 80]);
		}
	});

	test('a slot inside the part is covered where each picture has it', async () => {
		// A dialog frame 100x90 at 10,10 with its body slot inside; built 10px taller, body lower.
		const frame = { x: 10, y: 10, width: 100, height: 90 };
		const body = { x: 20, y: 30, width: 80, height: 50 };
		const seen = { x: 21, y: 40, width: 80, height: 50 };
		const report = shellReport({
			shell: { name: 'dialog-body', box: body, from: 'derived', seen },
			advisory: { design: frame, built: { ...frame, height: 100 } }
		});
		const crop = shellPicture({ at: { ...body, x: 10, y: 20 }, size: [100, 90] });
		const shot = built({ at: { ...seen, x: 11, y: 30 }, size: [100, 100] });
		const { calls } = await looked([crop, shot], report);
		const [{ design, built: shown }] = calls;
		const covered = pixel(design, 50, 45);
		expect(covered).not.toEqual(tones.white);
		expect([pixel(design, 10, 20), pixel(design, 89, 69)]).toEqual([covered, covered]);
		expect([pixel(shown, 11, 30), pixel(shown, 90, 79)]).toEqual([covered, covered]);
		expect([pixel(design, 9, 20), pixel(design, 10, 70)]).toEqual([tones.page, tones.page]);
		expect([pixel(shown, 10, 30), pixel(shown, 11, 29)]).toEqual([tones.page, tones.page]);
	});
});

describe('a stored bundle of a layout with a slot', () => {
	test('a re-judge covers the slot too', () =>
		withTempDir('eye-rejudge-slot-', async (root) => {
			const folder = join(root, 'HubMembersPage/layout-0');
			await mkdir(folder, { recursive: true });
			await writeFile(join(folder, 'design.png'), designed());
			await writeFile(join(folder, 'built.png'), built());
			await writeFile(join(folder, 'verdict.json'), JSON.stringify(shellReport()));
			const { reviewer } = looking();
			const [row] = await rejudgeBundles([folder], { reviewer: () => reviewer });
			expect(row).toMatchObject({ outcome: 'too-strict', real: [] });
		}));
});

describe('what the reviewer is told of a slot', () => {
	test('the covered area is named a slot that is not judged, and the model gets it covered', async () => {
		const { prompt, images } = await told(shellReport());
		expect(prompt).toContain('page content slot');
		expect(prompt).toContain('is not judged');
		expect(pixel(images[0], 75, 15)).toEqual(pixel(images[1], 75, 15));
	});

	test('a part without a slot is told nothing of one and its pictures are sent as they are', async () => {
		const plain = shellReport({ shell: undefined });
		const { prompt, images } = await told(plain);
		expect(prompt).not.toMatch(/slot|rectangle/);
		expect(images).toEqual([designed(), built()]);
	});
});

describe('kept answers of a layout with a slot', () => {
	const pair = () => ({ design: designed(), built: built(), rows: shellReport().failures });
	const sonnet = { model: 'claude-sonnet-5-5', effort: 'high' };

	test('the instruction of a covered slot is part of the key', () => {
		const covered = { ...pair(), slot: 'page-content' };
		expect(eyeReviewKey(covered, sonnet)).not.toBe(eyeReviewKey(pair(), sonnet));
		expect(eyeReviewKey(covered, sonnet)).not.toBe(
			eyeReviewKey({ ...pair(), slot: 'dialog-body' }, sonnet)
		);
	});

	test('an answer kept for the uncovered pictures is never reused, and a covered one is', () =>
		withTempDir('part-eye-slot-cache-', async (folder) => {
			const cache = join(folder, 'eye-review');
			const { reviewer, calls } = looking();
			const judged = async (report: PartReport) => {
				await shellPictured(folder, report, [designed(), built()]);
				await eyeTier(report, { reviewer: () => reviewer, cache });
				return report.eyeReview;
			};
			const uncovered = await judged(shellReport({ shell: undefined }));
			const covered = await judged(shellReport());
			expect([uncovered?.verdict, covered?.verdict]).toEqual(['real', 'too-strict']);
			expect(covered?.key).not.toBe(uncovered?.key);
			expect(calls).toHaveLength(2);
			expect(await judged(shellReport())).toMatchObject({ cached: true, key: covered?.key });
			expect(calls).toHaveLength(2);
		}));
});

describe('a slot that cannot be covered fails closed', () => {
	const wide = shellPicture({ size: [220, 80] });
	test.each([
		['a slot the tester did not see', { shell: { name: 'page-content', box: slot, from: 'plan' } }],
		['a part whose box is not recorded', { advisory: undefined }],
		['a design crop that is not the part with its slot', {}, [wide, built()]],
		['a picture that is no PNG', {}, [designed(), Buffer.from('not a picture')]]
	] as [string, Partial<PartReport>, Buffer[]?][])(
		'%s: no reviewer is asked and the tier-1 fail stands',
		(_name, more, pair = [designed(), built()]) =>
			withTempDir('part-eye-slot-closed-', async (folder) => {
				runner.call.mockReset();
				const report = await shellPictured(folder, shellReport(more), pair);
				// The fake that would excuse every row: it must not be the one to decide.
				const reviewer = () =>
					eyeReviewerFrom({}, { HARNESS_BUILD_MOCK_EYE: 'too-strict' }, folder);
				expect(await eyeTier(report, { reviewer })).toBe('not-run');
				expect(report).toMatchObject({ verdict: 'fail', failures: shellReport().failures });
				expect(report.eyeReview).toBeUndefined();
				expect(report.notes).toEqual([
					expect.stringMatching(/^eye review did not run: .*slot.*the tier-1 fail stands/)
				]);
				expect(runner.call).toHaveBeenCalledTimes(0);
			})
	);

	test('a part without a slot is reviewed as before, whatever its pictures are', () =>
		withTempDir('part-eye-slot-plain-', async (folder) => {
			const report = await pictured(folder, tierOne());
			const reviewer = () => eyeReviewerFrom({}, { HARNESS_BUILD_MOCK_EYE: 'too-strict' }, folder);
			expect(await eyeTier(report, { reviewer })).toBe('too-strict');
		}));
});

describe('a container part with plan slots under the eye review', () => {
	test('a single plan slot with room is covered alike, and outside diffs stay REAL', async () => {
		const pair = containerPair([cardSlots[1]], cardRoom);
		const { report, outcome, calls } = await looked(pair, containerReport(), cardRoom.box);
		expect([outcome, report.eyeReview?.slot]).toEqual(['too-strict', 'body']);
		expect(eyeReviewLine(report.eyeReview!)).toContain('high, body slot covered)');
		const [{ design, built: shown }] = calls;
		const grey = pixel(design, 50, 70);
		expect([pixel(design, 20, 56), pixel(shown, 159, 101)]).toEqual([grey, grey]);
		expect([pixel(design, 12, 14), pixel(design, 19, 56)]).toEqual([tones.soft, tones.page]);
		const diff = containerPair([cardSlots[1]], { mark: tones.dark });
		expect((await looked(diff, containerReport())).outcome).toBe('real');
	});

	test('every plan slot of a multi-slot container is covered and named in the prompt', async () => {
		const pair = containerPair(cardSlots);
		const report = containerReport({ slots: cardSlots });
		const { outcome, calls } = await looked(pair, report);
		expect([outcome, report.eyeReview?.slots]).toEqual(['too-strict', ['toolbar', 'body']]);
		expect(eyeReviewLine(report.eyeReview!)).toContain('high, toolbar, body slots covered)');
		const [{ design, built: shown }] = calls;
		expect([pixel(design, 20, 20), pixel(design, 20, 60)]).toEqual([
			pixel(shown, 20, 20),
			pixel(shown, 20, 60)
		]);
		expect([pixel(design, 20, 38), pixel(shown, 20, 38)]).toEqual([tones.page, tones.page]);
		const { prompt, images } = await told(containerReport({ slots: cardSlots }), pair);
		expect(prompt).toMatch(/toolbar and body slots.*are not judged/);
		expect(pixel(images[0], 20, 60)).toEqual(pixel(images[1], 20, 60));
	});

	test('container plan slots that cannot be covered fail closed', () =>
		withTempDir('part-eye-container-closed-', async (folder) => {
			const whole = [{ part: 'All', prop: 'children', box: card, frame: true as const }];
			const cases: [Partial<PartReport>, Buffer[], typeof cardRoom.box | undefined][] = [
				[{ advisory: undefined }, containerPair(), undefined],
				[{ slots: whole }, containerPair(whole, cardRoom), cardRoom.box]
			];
			for (const [more, pair, cropBox] of cases) {
				const report = await shellPictured(folder, containerReport(more), pair, cropBox);
				const reviewer = () =>
					eyeReviewerFrom({}, { HARNESS_BUILD_MOCK_EYE: 'too-strict' }, folder);
				expect(await eyeTier(report, { reviewer })).toBe('not-run');
				expect(report.notes).toEqual([expect.stringMatching(/^eye review did not run: .*slot/)]);
			}
		}));
});

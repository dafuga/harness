// @harness-uid u_kw7hf3onif
import { answered } from './partEyeAnswer';
import { isVisualRow } from './partEyeKinds';
import { eyeNotRunNote, firstLine, toleratedNote } from './partEyeLines';
import { passLook } from './partEyePass';
import { pictureBytes, picturePair } from './partEyePair';
import { eyeViews, joinedAnswer, type EyeView, type EyeViewAnswer } from './partEyeViews';
import type { EyeAnswer, EyeBy, EyeOutcome, EyePair, EyePorts } from './partEyeReview.types';
import type { PartReport } from './partTester.types';

/** The pair a view is judged on: the phone design crop and phone built picture, or the report's. */
async function viewPair(report: PartReport, view: EyeView, ports: EyePorts): Promise<EyePair> {
	if (!view.phone) return picturePair({ ...report, failures: view.rows }, ports.pictures);
	const design = await pictureBytes(view.phone.design, 'phone design crop');
	const built = await pictureBytes(view.phone.built, 'phone built picture');
	return { design, built, rows: view.rows };
}

/**
 * Write a sound answer into the report. Too strict: the part passes, its tier-1 rows move out
 * of `failures` into `tolerated`, and each is noted. Real: the part fails on the rows the
 * reviewer holds real (all of them when it names none) and the others are tolerated; the
 * reason is kept with the model in `eyeReview`, where the retry and the receipt read it.
 */
export function settleEyeReview(report: PartReport, answer: EyeAnswer, by: EyeBy): void {
	const real = new Set(answer.verdict === 'real' ? answer.real : []);
	const every = answer.verdict === 'real' && !real.size;
	const isReal = (index: number) => every || real.has(index + 1);
	const tolerated = report.failures.filter((_, index) => !isReal(index));
	report.failures = report.failures.filter((_, index) => isReal(index));
	report.verdict = report.failures.length ? 'fail' : 'pass';
	if (tolerated.length) report.tolerated = tolerated;
	const passed = report.verdict === 'pass';
	report.notes.push(...tolerated.map((row) => toleratedNote(row, passed)));
	report.eyeReview = { verdict: answer.verdict, reason: answer.reason, ...by };
}

/**
 * Tier 2 of a part's verdict. Tier 1, the pixel and geometry checks, is left as it is: a pass
 * stays a pass and asks no reviewer. So does a fail that holds a row no eye can excuse
 * (render, compose, scaffold, swap, slot, a look nobody read, a row measured at a narrower
 * screen than the pictures when no phone pair is given): it fails as before. Any other tier-1
 * fail is shown to the reviewer: the design crop beside the built picture, blind, without the
 * failed rows unless the reviewer is one that reads them; rows measured at the phone size are
 * judged apart, on the phone design crop beside the phone built picture. A layout's slot is
 * covered in both pictures first: what it holds is a stand-in, not the part. Only what the
 * reviewer holds real still fails. It fails closed: without a picture pair, a slot that can be
 * covered, a reviewer or a sound answer the tier-1 fail stands, and a note says the review did
 * not run.
 */
export async function eyeTier(report: PartReport, ports: EyePorts): Promise<EyeOutcome> {
	if (!report.failures.length) return passLook(report, ports);
	const views = report.failures.every(isVisualRow) && eyeViews(report, ports.phone);
	if (!views) return 'unexcused';
	try {
		// Every pair is read before any review is paid for: one that cannot be leaves the fail.
		const pairs: EyePair[] = [];
		for (const view of views) pairs.push(await viewPair(report, view, ports));
		const reviewer = ports.reviewer();
		const answers: EyeViewAnswer[] = [];
		for (const [at, view] of views.entries())
			answers.push({ view, ...(await answered(pairs[at], reviewer, ports.cache)) });
		const { answer, by } = joinedAnswer(report.failures, answers);
		settleEyeReview(report, answer, by);
		return answer.verdict;
	} catch (error) {
		report.notes.push(eyeNotRunNote(firstLine(error)));
		return 'not-run';
	}
}

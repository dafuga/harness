// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { eyeReviewKey, keepEyeAnswer, keptEyeAnswer } from './partEyeCache';
import { isVisualRow } from './partEyeKinds';
import { eyeNotRunNote, toleratedNote } from './partEyeLines';
import { readEyeAnswer } from './partEyePrompt';
import { coverSlot } from './partEyeSlot';
import { eyeViews, joinedAnswer, type EyeView, type EyeViewAnswer } from './partEyeViews';
import { unpicturedWhy } from './partEyeWhy';
import type {
	EyeAnswer,
	EyeBy,
	EyeOutcome,
	EyePair,
	EyePorts,
	EyeReviewer
} from './partEyeReview.types';
import type { PartReport } from './partTester.types';

const firstLine = (error: unknown) =>
	(error instanceof Error ? error.message : String(error)).split('\n')[0].slice(0, 300);

/** One picture of the pair, or the reason there is no pair to show a reviewer. */
async function pictureBytes(path: string, what: string): Promise<Buffer> {
	const bytes = await readFile(path).catch(() => undefined);
	if (bytes?.length) return bytes;
	throw new Error(`no picture pair: the ${what} ${basename(path)} cannot be read`);
}

/**
 * The design crop and the built picture of a tier-1 fail, as a reviewer is shown them: the
 * report's own, or a bundle's, and a layout's slot covered alike in both. A fail the tester
 * left without a pair says why it took none.
 */
async function picturePair(report: PartReport, given: EyePorts['pictures']): Promise<EyePair> {
	const own = report.picture && { design: report.picture.crop, built: report.picture.built };
	const from = given ?? own;
	if (!from) throw new Error(`no picture pair: ${unpicturedWhy(report)}`);
	const design = await pictureBytes(from.design, 'design crop');
	const built = await pictureBytes(from.built, 'built picture');
	return coverSlot(report, { design, built, rows: report.failures });
}

/** The pair a view is judged on: the phone design crop and phone built picture, or the report's. */
async function viewPair(report: PartReport, view: EyeView, ports: EyePorts): Promise<EyePair> {
	if (!view.phone) return picturePair({ ...report, failures: view.rows }, ports.pictures);
	const design = await pictureBytes(view.phone.design, 'phone design crop');
	const built = await pictureBytes(view.phone.built, 'phone built picture');
	return { design, built, rows: view.rows };
}

function coveredMeta(pair: EyePair): Pick<EyeBy, 'slot' | 'slots'> {
	if (pair.slots?.length) return { slots: pair.slots };
	return pair.slot ? { slot: pair.slot } : {};
}

/** The answer on a pair: the one kept for exactly this pair, rows and model, else a paid one. */
async function answered(
	pair: EyePair,
	reviewer: EyeReviewer,
	cache?: string
): Promise<{ answer: EyeAnswer; by: EyeBy }> {
	const { model, effort, mock, rows } = reviewer;
	const told = { ...(rows ? { rows } : {}), ...coveredMeta(pair) };
	const who = { model, effort, ...(mock ? { mock } : {}), ...told };
	const key = eyeReviewKey(pair, reviewer);
	// Only a reviewer that was shown the rows may number them.
	const shown = rows ? pair.rows.length : undefined;
	const kept = await keptEyeAnswer(cache, key, shown);
	if (kept) return { answer: kept, by: { ...who, cached: true, costUsd: 0, key } };
	const reply = await reviewer.review(pair);
	const answer = readEyeAnswer(reply.data, shown);
	const paid = reply.costUsd === undefined ? {} : { costUsd: reply.costUsd };
	const by: EyeBy = { ...who, ...paid, key };
	// A cache that cannot be written costs a second review later, never this verdict.
	await keepEyeAnswer(cache, answer, by).catch(() => undefined);
	return { answer, by };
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
	if (!report.failures.length) return 'pass';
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

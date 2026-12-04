// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { eyeReviewKey, keepEyeAnswer, keptEyeAnswer } from './partEyeCache';
import { isVisualRow, offPictureRows } from './partEyeKinds';
import { eyeNotRunNote, toleratedNote } from './partEyeLines';
import { readEyeAnswer } from './partEyePrompt';
import { coverSlot } from './partEyeSlot';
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

/** The answer on a pair: the one kept for exactly this pair, rows and model, else a paid one. */
async function answered(
	pair: EyePair,
	reviewer: EyeReviewer,
	cache?: string
): Promise<{ answer: EyeAnswer; by: EyeBy }> {
	const { model, effort, mock, rows } = reviewer;
	const told = { ...(rows ? { rows } : {}), ...(pair.slot ? { slot: pair.slot } : {}) };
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
 * (render, compose, scaffold, swap, slot, a look nobody read, a row measured at another screen
 * size than the pictures): it fails as before. Any other tier-1 fail is shown to the
 * reviewer: the design crop beside the built picture, blind, without the failed rows unless
 * the reviewer is one that reads them. A layout's slot is covered in both pictures first: what
 * it holds is a stand-in, not the part. Only what the reviewer holds real still fails. It fails
 * closed: without a picture pair, a slot that can be covered, a reviewer or a sound answer the
 * tier-1 fail stands, and a note says the review did not run.
 */
export async function eyeTier(report: PartReport, ports: EyePorts): Promise<EyeOutcome> {
	if (!report.failures.length) return 'pass';
	if (!report.failures.every(isVisualRow) || offPictureRows(report).length) return 'unexcused';
	try {
		const pair = await picturePair(report, ports.pictures);
		const { answer, by } = await answered(pair, ports.reviewer(), ports.cache);
		settleEyeReview(report, answer, by);
		return answer.verdict;
	} catch (error) {
		report.notes.push(eyeNotRunNote(firstLine(error)));
		return 'not-run';
	}
}

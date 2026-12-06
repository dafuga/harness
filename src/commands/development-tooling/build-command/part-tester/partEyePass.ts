// @harness-uid u_kw7hf3onif
import { answered } from './partEyeAnswer';
import { eyePassNotRunNote, firstLine } from './partEyeLines';
import { picturePair } from './partEyePair';
import type { EyeAnswer, EyeBy, EyeOutcome, EyePorts } from './partEyeReview.types';
import type { PartReport } from './partTester.types';

/** How many blind looks at passing parts a build lets each part check take, both themes together. */
export const eyePassLooks = 2;

/** The size of a PNG as its header gives it: how a look names the picture it judged. */
const sizeOf = (png: Buffer) => `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;

/**
 * Pure: the allowance of looks a check was given as `--eye-pass N`: N looks in all, shared by
 * its themes. Nothing, or anything that is not a whole number above zero, allows none.
 */
export function passAllowance(asked?: string): EyePorts['pass'] {
	const left = /^\d+$/.test(asked ?? '') ? Number(asked) : 0;
	return left > 0 ? { left } : undefined;
}

/**
 * Write a look's answer into the report. A part it finds right stays passed, the look kept
 * with who gave it and what it cost. One it finds wrong fails on a single `eye` row that carries
 * the reviewer's reason, so the builder knows what to change.
 */
function settleLook(report: PartReport, answer: EyeAnswer, by: EyeBy, viewport: string): void {
	report.eyeReview = { verdict: answer.verdict, reason: answer.reason, ...by };
	if (answer.verdict !== 'real') return;
	report.failures.push({
		...{ row: report.part, check: 'eye', viewport },
		expected: 'the built part looks like the design crop to a person at normal viewing size',
		seen: answer.reason
	});
	report.verdict = 'fail';
}

/**
 * The blind look at a part tier 1 passed: a pass is no proof that the part looks right, so
 * while the check has looks left, the reviewer is shown the design crop beside the built picture,
 * with no rows, and keeps "real" for a clear difference. A look is paid for once per pair of
 * pictures (a kept answer is reused) and is capped by the looks the check may take. It fails
 * open: without a pair, a reviewer or a sound answer the tier-1 pass stands, and a note says the
 * look did not run.
 */
export async function passLook(report: PartReport, ports: EyePorts): Promise<EyeOutcome> {
	const { pass } = ports;
	if (!pass || pass.left <= 0) return 'pass';
	pass.left -= 1;
	try {
		const pair = { ...(await picturePair(report, ports.pictures)), look: 'pass' as const };
		const { answer, by } = await answered(pair, ports.reviewer(), ports.cache);
		settleLook(report, answer, by, sizeOf(pair.built));
		return answer.verdict === 'real' ? 'real' : 'pass';
	} catch (error) {
		report.notes.push(eyePassNotRunNote(firstLine(error)));
		return 'pass';
	}
}

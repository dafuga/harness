// @harness-uid u_kw7hf3onif
import { offPictureRows } from './partEyeKinds';
import type { EyeAnswer, EyeBy, EyePorts } from './partEyeReview.types';
import type { PartReport, RowFailure } from './partTester.types';

/** One picture pair a reviewer judges, and the failed rows it is shown for. */
export interface EyeView {
	rows: RowFailure[];
	/** The phone pair, set when the rows were measured at the phone size; else the report's own. */
	phone?: EyePorts['phone'];
}

/** A view's answer, as the reviewer gave it and who gave it. */
export interface EyeViewAnswer {
	view: EyeView;
	answer: EyeAnswer;
	by: EyeBy;
}

/**
 * Pure: the pairs a tier-1 fail is judged on. The rows in the desktop pictures are judged on
 * them; the rows measured at a narrower screen, as the phone rows of a desktop part are, on the
 * phone pair. Without a phone pair such rows are in no picture: none, so the fail stands.
 */
export function eyeViews(report: PartReport, phone: EyePorts['phone']): EyeView[] | undefined {
	const off = offPictureRows(report);
	if (!off.length) return [{ rows: report.failures }];
	if (!phone) return undefined;
	const desk = report.failures.filter((row) => !off.includes(row));
	return [...(desk.length ? [{ rows: desk }] : []), { rows: off, phone }];
}

/** Pure: the rows of a view its answer holds real: all of them when it names none. */
const realRows = ({ view, answer }: EyeViewAnswer) =>
	answer.verdict !== 'real'
		? []
		: view.rows.filter((_, index) => !answer.real.length || answer.real.includes(index + 1));

const said = ({ view, answer }: EyeViewAnswer) =>
	`${view.phone ? 'At phone size: ' : ''}${answer.reason}`;

/** Pure: one figure of the answers added up, to a tenth for seconds; nothing when none gave it. */
function summed(answers: EyeViewAnswer[], figure: 'costUsd' | 'seconds' | 'thoughtTokens') {
	const given = answers.flatMap(({ by }) => (by[figure] === undefined ? [] : [by[figure]]));
	const sum = given.reduce((total, one) => total + one, 0);
	if (!given.length) return undefined;
	return figure === 'seconds' ? Math.round(sum * 10) / 10 : sum;
}

/**
 * Pure: the answers on each pair as one answer on the report's rows. It is real when either is,
 * on the rows each holds real, with the reasons that say so; the reasons of both when both are
 * too strict. Who decided is the first reviewer, with the phone answer's key and both costs,
 * and what both took.
 */
export function joinedAnswer(
	failures: RowFailure[],
	answers: EyeViewAnswer[]
): { answer: EyeAnswer; by: EyeBy } {
	const [first] = answers;
	if (answers.length === 1 && !first.view.phone) return first;
	const real = answers.flatMap(realRows).map((row) => failures.indexOf(row) + 1);
	const verdict = real.length ? 'real' : 'too-strict';
	const told = answers.filter(({ answer }) => answer.verdict === verdict);
	const reason = told.map(said).join(' ');
	const phone = answers.find(({ view }) => view.phone)?.by.key;
	const cached = answers.every(({ by }) => by.cached);
	const by: EyeBy = { ...first.by, ...(phone ? { phone } : {}) };
	for (const figure of ['costUsd', 'seconds', 'thoughtTokens'] as const) {
		const total = summed(answers, figure);
		if (total === undefined) delete by[figure];
		else by[figure] = total;
	}
	if (!cached) delete by.cached;
	return { answer: { verdict, reason, real: real.sort((a, b) => a - b) }, by };
}

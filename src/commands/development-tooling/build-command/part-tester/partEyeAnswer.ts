// @harness-uid u_kw7hf3onif
import { eyeReviewKey, keepEyeAnswer, keptEyeAnswer } from './partEyeCache';
import { readEyeAnswer } from './partEyePrompt';
import type { EyeAnswer, EyeBy, EyePair, EyeReviewer, EyeTook } from './partEyeReview.types';

function coveredMeta(pair: EyePair): Pick<EyeBy, 'slot' | 'slots' | 'look'> {
	const look = pair.look ? { look: pair.look } : {};
	if (pair.slots?.length) return { ...look, slots: pair.slots };
	return pair.slot ? { ...look, slot: pair.slot } : look;
}

/** Pure: what a paid review says it took, each figure only when it gave one. */
function took({ seconds, thoughtTokens }: EyeTook): EyeTook {
	return {
		...(seconds === undefined ? {} : { seconds }),
		...(thoughtTokens === undefined ? {} : { thoughtTokens })
	};
}

/** The answer on a pair: the one kept for exactly this pair, rows and model, else a paid one. */
export async function answered(
	pair: EyePair,
	reviewer: EyeReviewer,
	cache?: string
): Promise<{ answer: EyeAnswer; by: EyeBy }> {
	const { model, effort, mock } = reviewer;
	// A look at a pass has no rows, whoever reads them: nothing failed to be numbered.
	const rows = reviewer.rows && !pair.look ? true : undefined;
	const told = { ...(rows ? { rows } : {}), ...coveredMeta(pair) };
	const who = { model, effort, ...(mock ? { mock } : {}), ...told };
	const key = eyeReviewKey(pair, { model, effort, rows });
	// Only a reviewer that was shown the rows may number them.
	const shown = rows ? pair.rows.length : undefined;
	const kept = await keptEyeAnswer(cache, key, shown);
	if (kept) return { answer: kept, by: { ...who, cached: true, costUsd: 0, key } };
	const reply = await reviewer.review(pair);
	const answer = readEyeAnswer(reply.data, shown);
	const paid = reply.costUsd === undefined ? {} : { costUsd: reply.costUsd };
	const by: EyeBy = { ...who, ...paid, ...took(reply), key };
	// A cache that cannot be written costs a second review later, never this verdict.
	await keepEyeAnswer(cache, answer, by).catch(() => undefined);
	return { answer, by };
}

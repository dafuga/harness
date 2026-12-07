// @harness-uid u_kw7hf3onif
import { claudeSignedIn } from './partEyeSignIn';
import { ownRowNotes } from './partOwnRows';
import { unpicturedSeen } from './partPicture';
import { driftSeen } from './partPictureBoard';
import type { PartReport } from './partTester.types';

/** Only a report from an older tester holds this row: a newer one compares the part with the render. */
const drift =
	'the stored design crop differs from how this computer renders the design, and the tester that judged this part did not compare it then: test the part again (harness build adopt <item> --part "<name>"), which holds it against this computer\'s render';
const reused =
	'a component reused as it is is judged on its own rows and no picture of it is taken';
const nothing = 'the part draws nothing to picture';

/**
 * Pure: why the tester left a tier-1 fail without a picture pair, read from its own rows and
 * notes: the stored crop differs from this computer's render, so nothing was compared; the
 * component is reused and judged on its rows; the part draws nothing; the crop cannot be read.
 */
export function unpicturedWhy({ failures, notes }: Pick<PartReport, 'failures' | 'notes'>): string {
	const seen = (start: string) => failures.some((row) => row.seen.startsWith(start));
	if (seen(driftSeen)) return drift;
	if (ownRowNotes({ notes }).length) return reused;
	if (seen(nothing)) return `the built ${nothing.slice(4)}`;
	if (seen(unpicturedSeen)) return 'the design crop is missing or cannot be read';
	return 'the tester took no picture of this part';
}

/** What a batch reads when the reviewer's Claude CLI has no sign-in, and what to do about it. */
export const notSignedIn =
	"the reviewer's Claude CLI is not signed in on this computer: sign it in, or put the signed-in claude first on PATH";

const runnerSaid = /^Claude did not produce a structured result \((.+)\)\.$/;
const plain: Record<string, string> = {
	authentication: notSignedIn,
	'provider limit': "the reviewer's Claude account is at its usage limit",
	'model unavailable': "the reviewer's model is not available to this Claude account",
	error_max_budget_usd: 'the review reached its money limit before it gave an answer'
};

/**
 * Pure: the model runner's reason for no answer, in plain words. `signedIn` is what the CLI
 * said of its sign-in when it ended with a bare error: a signed-out CLI is named as that.
 * Nothing for a reason it does not know.
 */
export function noAnswerWhy(reason: string, signedIn?: boolean): string | undefined {
	if (signedIn === false) return notSignedIn;
	if (plain[reason]) return plain[reason];
	return /^exit \d+$/.test(reason)
		? `the reviewer's Claude CLI ended with an error and gave no answer (${reason})`
		: undefined;
}

/**
 * Why a review by a model gave no answer, as one line for the note: stopped at its time limit
 * (with how far the runner says it had got: still thinking, or nothing from the model yet),
 * not started in time by a busy computer, a CLI that is not signed in, an account at its limit, a model it may not use, its money
 * limit. The Claude CLI ends a signed-out call with a bare error on a Mac, so after one its
 * sign-in is asked. Any other failure is told as it came.
 */
export async function reviewFailure(
	error: unknown,
	{ timeoutMs, waitMs }: { timeoutMs: number; waitMs: number }
): Promise<string> {
	const said = (error instanceof Error ? error.message : String(error)).split('\n')[0];
	const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;
	const past = / ran past the call limit \([^)]*\)(?:: (.+?))?\.?$/.exec(said);
	if (past)
		return `the reviewer gave no answer within ${seconds(timeoutMs)} of starting${past[1] ? `: ${past[1]}` : ''}`;
	if (/^Resource queue wait timed out/.test(said))
		return `this computer was too busy to start the reviewer within ${seconds(waitMs)}`;
	const reason = runnerSaid.exec(said)?.[1];
	if (!reason) return said;
	const bare = /^exit \d+$/.test(reason);
	return noAnswerWhy(reason, bare ? await claudeSignedIn() : undefined) ?? said;
}

// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../../core/errors';
import { eyeModelChoice, modelEyeReviewer } from './partEyeModel';
import type { EyeAsk, EyeLimits, EyeReviewer, EyeVerdict } from './partEyeReview.types';

/**
 * The one switch of mock mode: set in the environment, the fake reviews and no model is called.
 * Its value is what the fake answers: `real` (also `1`) or `too-strict`.
 */
export const eyeMockSwitch = 'HARNESS_BUILD_MOCK_EYE';

const scripts: Record<string, EyeVerdict> = {
	...{ '1': 'real', real: 'real' },
	'too-strict': 'too-strict'
};

/**
 * The deterministic fake reviewer: every tier-1 row real, or every row too strict, as its
 * script says, at no cost. A script it does not know makes it fail, as a model that is down does.
 */
export function mockEyeReviewer(script: string): EyeReviewer {
	return {
		...{ model: 'mock', effort: script, mock: true },
		review: async ({ rows }) => {
			const verdict = scripts[script];
			if (!verdict)
				throw new Error(`the MOCK eye reviewer answers real or too-strict, not "${script}"`);
			const real = verdict === 'real';
			const held = real ? 'real' : 'too strict';
			const reason = `MOCK: the fake reviewer holds every tier-1 row ${held}.`;
			const realRows = real ? rows.map((_, index) => index + 1) : [];
			return { data: { verdict, reason, realRows }, costUsd: 0 };
		}
	};
}

/** What the fake is to answer, or nothing when mock mode is off. */
function mockScript(asked: EyeAsk['mock'], env: Record<string, string | undefined>) {
	const set = env[eyeMockSwitch];
	const on = set && set !== '0' ? set : undefined;
	if (typeof asked === 'string') return asked;
	return asked ? (on ?? '1') : on;
}

/**
 * Pure: whether a part check is to run the eye review at all: only when it names a reviewer or
 * mock mode is on. A build names one for every part check; a check run by hand without one, or
 * queued by an older build, stays tier 1 alone and pays nothing.
 */
export const eyeReviewAsked = (ask: EyeAsk, env: Record<string, string | undefined>) =>
	[ask.model, ask.disputed, mockScript(ask.mock, env)].some(Boolean);

/**
 * The reviewer of a run: the fake in mock mode (the switch, or asked for outright), else the
 * model that was asked for. Throws when the model cannot be called, and in production for the
 * fake: the eye review tier then lets the tier-1 fail stand.
 */
export function eyeReviewerFrom(
	ask: EyeAsk,
	env: Record<string, string | undefined>,
	cwd: string,
	limits?: EyeLimits
): EyeReviewer {
	const script = mockScript(ask.mock, env);
	const shown = ask.rows ? { rows: true } : {};
	if (!script) return modelEyeReviewer(cwd, { ...eyeModelChoice(ask), ...shown }, limits);
	if (env.NODE_ENV === 'production')
		throw new ExpectedCliError('The MOCK eye reviewer is refused in production.');
	return mockEyeReviewer(script);
}

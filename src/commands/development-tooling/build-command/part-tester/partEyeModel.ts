// @harness-uid u_kw7hf3onif
import {
	assertHaikuMaxSpec,
	commandEffort,
	commandModel,
	commandModelSpec
} from '../commandModelRoute';
import { eyeReviewTime } from './partCheckTime';
import { eyeAnswerSchema, eyePairPrompt } from './partEyePrompt';
import type { EyeAsk, EyeLimits, EyeModel, EyeReviewer } from './partEyeReview.types';
import { signInProcess } from './partEyeSignIn';
import { reviewFailure } from './partEyeWhy';

/** Who reviews a tier-1 fail: always Claude Haiku at max effort. */
export const defaultEyeModel = commandModelSpec;

/**
 * Pure: the model and effort that review: always Claude Haiku at max effort, with no lower effort
 * and no escalation to another model.
 */
export function eyeModelChoice({ model, disputed }: Pick<EyeAsk, 'model' | 'disputed'>): EyeModel {
	if (typeof disputed === 'string') assertHaikuMaxSpec(disputed, 'the eye reviewer');
	assertHaikuMaxSpec(model, 'the eye reviewer');
	return { model: commandModel, effort: commandEffort };
}

/**
 * Pure: a build's reviewer as it is kept in the receipt and passed to every part check:
 * always `claude-haiku-5-5:max`.
 */
export function buildEyeModel(asked?: string): string {
	const { model, effort } = eyeModelChoice({ model: asked });
	return `${model}:${effort}`;
}

/**
 * What one paid review may take unless told: half a dollar, and a small part's time: 150 s once
 * this computer lets its call run, and 100 s of waiting for that before: together less time
 * than a part check has. A part check gives the page's review its longer time.
 */
const usual = { budgetUsd: () => 0.5, ...eyeReviewTime('component') };

/**
 * The reviewer that asks a model: the structured, picture-carrying Claude call the build's plan
 * stage already makes, with the design crop first and the built picture second, and the
 * failed rows only when the choice says so. It is loaded
 * only when a review is run, so a verdict that needs none starts no model runner. The reviewer's
 * Claude CLI is started as the user of this process, and a call that gives no answer says why.
 * An answer comes with the seconds it ran, counted as its limit is, and the tokens it thought.
 */
export function modelEyeReviewer(
	cwd: string,
	choice: EyeModel,
	limits: EyeLimits = {}
): EyeReviewer {
	const { budgetUsd, timeoutMs, waitMs } = { ...usual, ...limits };
	const { model, effort, rows } = choice;
	return {
		...choice,
		review: async (pair) => {
			// The runner starts the reviewer's Claude CLI from this process: name its user first.
			signInProcess();
			const { structuredDesignCall } =
				await import('../../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall');
			let [asked, waited] = [performance.now(), 0];
			const result = await structuredDesignCall(cwd, {
				...{ model, effort, budget: budgetUsd(), schema: eyeAnswerSchema },
				// Blind unless asked: the two pictures and the definitions, no tier-1 row.
				prompt: eyePairPrompt(pair, rows),
				images: [pair.design, pair.built],
				// A verdict of the tester: it waits ahead of coding work, and its time limit
				// starts when its call runs, so a busy queue does not end a review unasked.
				...{ priority: 'agent-test' as const, limitMs: timeoutMs, waitTimeoutMs: waitMs },
				onAdmitted: (queuedMs) => void (waited = queuedMs)
			}).catch(async (error: unknown) => {
				// The note of a review that did not run says why, in words a batch can act on.
				throw new Error(await reviewFailure(error, { timeoutMs, waitMs }), { cause: error });
			});
			const seconds = Math.round((performance.now() - asked - waited) / 100) / 10;
			const thought = 'thoughtTokens' in result ? result.thoughtTokens : undefined;
			const took = { seconds, ...(thought === undefined ? {} : { thoughtTokens: thought }) };
			return { data: result.data, costUsd: result.costUsd, ...took };
		}
	};
}

// @harness-uid u_kw7hf3onif
import {
	ladderFrom,
	parseTrackerModelSpec
} from '../../../../utils/agents-providers/parseTrackerModelSpec';
import { eyeAnswerSchema, eyePairPrompt } from './partEyePrompt';
import type { EyeAsk, EyeLimits, EyeModel, EyeReviewer } from './partEyeReview.types';
import { signInProcess } from './partEyeSignIn';
import { reviewFailure } from './partEyeWhy';

/** Who reviews a tier-1 fail unless another model is asked. */
export const defaultEyeModel = 'claude-sonnet-5-5:high';

/** The stronger models a disputed verdict is reviewed again with. */
const disputedModels: Record<string, string> = {
	...{ opus: 'claude-opus-5-5', 'claude-opus-5-5': 'claude-opus-5-5' },
	...{ fable: 'claude-fable-5-2', 'claude-fable-5-2': 'claude-fable-5-2' }
};

function disputedModel(asked: string | true): string {
	const model = disputedModels[asked === true ? 'opus' : asked.toLowerCase()];
	if (!model) throw new RangeError(`a disputed review is run by opus or fable, not "${asked}"`);
	return model;
}

/**
 * Pure: the model and effort that review, from what was asked: `model[:effort]` as the tracker
 * and the plan steps name models, at high effort unless one is given; Sonnet when nothing is
 * asked; Opus or Fable for a disputed verdict. Throws for a model the build's Claude runner
 * cannot call.
 */
export function eyeModelChoice({ model, disputed }: Pick<EyeAsk, 'model' | 'disputed'>): EyeModel {
	const spec = disputed ? disputedModel(disputed) : (model ?? defaultEyeModel);
	const chosen = parseTrackerModelSpec(spec.includes(':') ? spec : `${spec}:high`, ladderFrom());
	if (chosen.cli !== 'claude')
		throw new RangeError(`the eye reviewer must be a Claude model, not ${chosen.model}`);
	return { model: chosen.model, effort: chosen.effort };
}

/**
 * Pure: a build's reviewer as it is kept in the receipt and passed to every part check:
 * `model:effort`, Sonnet high unless the build was started with another.
 */
export function buildEyeModel(asked?: string): string {
	const { model, effort } = eyeModelChoice({ model: asked });
	return `${model}:${effort}`;
}

/** What one paid review may take unless told: half a dollar, and less time than a part check has. */
const usual = { budgetUsd: () => 0.5, timeoutMs: 150_000 };

/**
 * The reviewer that asks a model: the structured, picture-carrying Claude call the build's plan
 * stage already makes, with the design crop first and the built picture second, and the
 * failed rows only when the choice says so. It is loaded
 * only when a review is run, so a verdict that needs none starts no model runner. The reviewer's
 * Claude CLI is started as the user of this process, and a call that gives no answer says why.
 */
export function modelEyeReviewer(
	cwd: string,
	choice: EyeModel,
	limits: EyeLimits = {}
): EyeReviewer {
	const { budgetUsd, timeoutMs } = { ...usual, ...limits };
	const { model, effort, rows } = choice;
	return {
		...choice,
		review: async (pair) => {
			const signal = AbortSignal.timeout(timeoutMs);
			// The runner starts the reviewer's Claude CLI from this process: name its user first.
			signInProcess();
			const { structuredDesignCall } =
				await import('../../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall');
			const result = await structuredDesignCall(cwd, {
				...{ model, effort, budget: budgetUsd(), schema: eyeAnswerSchema },
				// Blind unless asked: the two pictures and the definitions, no tier-1 row.
				prompt: eyePairPrompt(pair, rows),
				images: [pair.design, pair.built],
				signal
			}).catch(async (error: unknown) => {
				// The note of a review that did not run says why, in words a batch can act on.
				throw new Error(await reviewFailure(error, { signal, timeoutMs }), { cause: error });
			});
			return { data: result.data, costUsd: result.costUsd };
		}
	};
}

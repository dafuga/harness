import { z } from 'zod';
import { joinHistories } from './refineScores';

export const roundSchema = z.looseObject({
	best: z.looseObject({ commit: z.string(), cases: z.array(z.unknown()).optional() }),
	history: z.array(z.unknown())
});
export const decisionSchema = z.looseObject({
	action: z.enum(['again', 'land', 'review']),
	reason: z.string()
});

/** One wave of parts after its last round. */
export type Measured = {
	result: z.infer<typeof roundSchema>;
	decision: z.infer<typeof decisionSchema>;
	rounds: number;
	/** The run itself failed, so nothing may be published. */
	stopped?: string;
};

/** Every wave is measured alone, so together they are only a result once all is measured again. */
export function joinWaves(done: Measured[], last: Measured): Measured {
	const cases = done.flatMap(({ result }) => result.best.cases ?? []);
	const failed = done.filter(({ decision }) => decision.action !== 'land');
	return {
		result: {
			best: { commit: last.result.best.commit, cases },
			history: joinHistories(
				done.map(({ result }) => ({ history: result.history, cases: result.best.cases ?? [] }))
			)
		},
		decision: {
			action: failed.length ? 'review' : 'land',
			reason: [...new Set(failed.map(({ decision }) => decision.reason))].join('; ')
		},
		rounds: done.reduce((sum, { rounds }) => sum + rounds, 0)
	};
}

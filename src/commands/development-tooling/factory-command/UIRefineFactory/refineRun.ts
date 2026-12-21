import { join } from 'node:path';
import { z } from 'zod';
import type { FactoryRunModelCaller } from '../factoryRun.types';
import { builtinFactoryRoot } from '../factoryRunLoad';
import { liveModelCaller } from '../factoryRunModel';
import { runFactory } from '../factoryRunRunner';
import type { RefineDeps, RefinePageRequest, RefinePageResult } from './refineRun.types';

const factory = 'UIRefineFactory';
const capReached = /PAGE_CAP_REACHED|E_BUDGET_CAP/;
const roundSchema = z.looseObject({
	best: z.looseObject({ commit: z.string() }),
	history: z.array(z.unknown())
});
const decisionSchema = z.looseObject({
	action: z.enum(['again', 'land', 'review']),
	reason: z.string()
});
type Flow = 'verify' | 'round' | 'settle';

/** A model call that is still running when the page's time is up counts as a reached cap. */
export function withinTime(
	call: FactoryRunModelCaller,
	leftMs: () => number
): FactoryRunModelCaller {
	const timeUp = () => Error("PAGE_CAP_REACHED: the page's time is used up");
	return async (request) => {
		if (leftMs() <= 0) throw timeUp();
		let timer: ReturnType<typeof setTimeout> | undefined;
		const stop = new Promise<never>((_, fail) => {
			timer = setTimeout(() => fail(timeUp()), leftMs());
		});
		try {
			return await Promise.race([call(request), stop]);
		} finally {
			clearTimeout(timer);
		}
	};
}

function pageRun(request: RefinePageRequest, deps: RefineDeps) {
	const { maxRounds = 5, maxUsd = 2, maxMinutes = 10, worktree, ...page } = request;
	const built = builtinFactoryRoot();
	const started = deps.now();
	const elapsed = () => Math.round(deps.now() - started);
	const leftMs = () => maxMinutes * 60_000 - elapsed();
	let spent = 0;
	const flow = async (name: Flow, round: number, extra: Record<string, unknown>) => {
		const outputs: Record<string, unknown> = {};
		const receipt = await deps.runFactory(factory, {
			root: worktree,
			outDir: join(worktree, '.cache/harness/refine', page.page, `${name}-${round}`),
			planPath: join(built, 'designs/factories', factory, 'factory.json'),
			stepsDir: join(built, 'output/built-factories', factory, 'steps'),
			flow: name,
			budgetUsd: Math.max(0.01, maxUsd - spent),
			modelCaller: withinTime(liveModelCaller(worktree), leftMs),
			inputs: {
				...page,
				worktree,
				round,
				'max-rounds': maxRounds,
				'max-usd': maxUsd,
				'max-minutes': maxMinutes,
				'spent-usd': spent,
				'elapsed-ms': elapsed(),
				...extra
			},
			onStepOutput: (_id, values) => Object.assign(outputs, values)
		});
		spent += receipt.costUsd;
		const failed = receipt.steps.find((step) => step.status === 'failed');
		return { outputs, error: failed && `${failed.stepId}: ${failed.error ?? 'failed'}` };
	};
	return { flow, spent: () => spent, elapsed };
}

/**
 * Measure a page, then refine and measure again until UIRefineFactory decides to stop. Every
 * choice is the factory's; this only repeats its flows and carries the best result along.
 */
export async function refinePage(
	request: RefinePageRequest,
	deps: RefineDeps = { runFactory, now: () => performance.now() }
): Promise<RefinePageResult> {
	const run = pageRun(request, deps);
	const end = (
		status: RefinePageResult['status'],
		reason: string,
		state: Pick<RefinePageResult, 'bestCommit' | 'rounds' | 'outcome'>
	) => ({ status, reason, ...state, costUsd: run.spent(), elapsedMs: run.elapsed() });
	const first = await run.flow('verify', 0, { best: null, history: [] });
	if (first.error) return end('stopped', first.error, { bestCommit: null, rounds: 0 });
	let result = roundSchema.parse(first.outputs['round-result']);
	let decision = decisionSchema.parse(first.outputs.decision);
	let round = 0;
	while (decision.action === 'again') {
		round++;
		const state = { best: result.best, history: result.history };
		const next = await run.flow('round', round, state);
		if (next.error) {
			if (!capReached.test(next.error))
				return end('stopped', next.error, { bestCommit: result.best.commit, rounds: round });
			decision = { action: 'review', reason: next.error };
			break;
		}
		result = roundSchema.parse(next.outputs['round-result']);
		decision = decisionSchema.parse(next.outputs.decision);
	}
	const settled = await run.flow('settle', round, {
		best: result.best,
		history: result.history,
		decision: decision.action,
		reason: decision.reason
	});
	const state = { bestCommit: result.best.commit, rounds: round };
	if (settled.error) return end('stopped', settled.error, state);
	const outcome = settled.outputs.outcome;
	const landed = z.looseObject({ landed: z.literal(true) }).safeParse(outcome).success;
	return end(landed ? 'landed' : 'review', decision.reason, { ...state, outcome });
}

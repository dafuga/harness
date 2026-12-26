import { join } from 'node:path';
import { z } from 'zod';
import type { FactoryOutsideAdapter, FactoryRunModelCaller } from '../factoryRun.types';
import { hostOutsideAdapter } from '../factoryRunAdapters';
import { builtinFactoryRoot } from '../factoryRunLoad';
import { liveModelCaller } from '../factoryRunModel';
import { runFactory } from '../factoryRunRunner';
import { refineRestoreStyles } from './refineFiles';
import { branchHolds } from './refinePublish';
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
const briefSchema = z.looseObject({
	pictures: z.array(z.looseObject({ difference: z.string().nullable() }))
});
type Flow = 'verify' | 'round' | 'settle';

const timeUp = () => Error("PAGE_CAP_REACHED: the page's time is used up");

/** A model call that is still running when the page's time is up counts as a reached cap. */
export function withinTime(
	call: FactoryRunModelCaller,
	leftMs: () => number
): FactoryRunModelCaller {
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

/** What only the caller knows joins the request: the base branch and the time really left. */
function withLimits(
	host: FactoryOutsideAdapter,
	page: { worktree: string; baseBranch: string },
	leftMs: () => number
): FactoryOutsideAdapter {
	return async (family, action, request) => {
		if (family === 'pull-request') return host(family, action, { ...page, ...request });
		if (family === 'unit-engine') {
			if (leftMs() <= 0) throw timeUp();
			return host(family, action, { ...request, timeoutMs: leftMs() });
		}
		const { branch, expectedCommit } = request;
		if (family === 'git' && typeof branch === 'string' && typeof expectedCommit === 'string')
			if (await branchHolds(page.worktree, branch, expectedCommit)) return { ok: true, branch };
		return host(family, action, request);
	};
}

/** The model sees the difference pictures of the brief it is asked about. */
function withPictures(
	call: FactoryRunModelCaller,
	outputs: Record<string, unknown>
): FactoryRunModelCaller {
	return (request) => {
		const brief = briefSchema.safeParse(outputs['refine-brief']).data;
		const images = (brief?.pictures ?? []).flatMap((shot) => shot.difference ?? []);
		return call({ ...request, images });
	};
}

function pageRun(request: RefinePageRequest, deps: RefineDeps) {
	const {
		maxRounds = 5,
		maxUsd = 2,
		maxMinutes = 10,
		worktree,
		baseBranch = 'main',
		...page
	} = request;
	const built = builtinFactoryRoot();
	const started = deps.now();
	const elapsed = () => Math.round(deps.now() - started);
	const leftMs = () => maxMinutes * 60_000 - elapsed();
	let spent = 0;
	const flow = async (name: Flow, round: number, extra: Record<string, unknown>) => {
		const outputs: Record<string, unknown> = {};
		const outDir = join(worktree, '.cache/harness/refine', page.page, `${name}-${round}`);
		const host = hostOutsideAdapter(worktree, outDir);
		const model = withPictures(liveModelCaller(worktree), outputs);
		const receipt = await deps.runFactory(factory, {
			root: worktree,
			outDir,
			outsideAdapter: withLimits(host, { worktree, baseBranch }, leftMs),
			planPath: join(built, 'designs/factories', factory, 'factory.json'),
			stepsDir: join(built, 'output/built-factories', factory, 'steps'),
			flow: name,
			budgetUsd: Math.max(0.01, maxUsd - spent),
			modelCaller: withinTime(model, leftMs),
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
	return { flow, spent: () => spent, elapsed, leftMs };
}

/**
 * Measure a page, then refine and measure again until UIRefineFactory decides to stop. Every
 * choice is the factory's; this only repeats its flows and carries the best result along.
 */
export async function refinePage(
	request: RefinePageRequest,
	deps: RefineDeps = { runFactory, now: () => performance.now(), restore: refineRestoreStyles }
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
			const { commit } = result.best;
			// A capture that ran out of time leaves the candidate checked out.
			await deps.restore('', { worktree: request.worktree, commit });
			if (!capReached.test(next.error) && run.leftMs() > 0)
				return end('stopped', next.error, { bestCommit: commit, rounds: round });
			decision = { action: 'review', reason: 'A cap was reached at ' + next.error };
			break;
		}
		result = roundSchema.parse(next.outputs['round-result']);
		decision = decisionSchema.parse(next.outputs.decision);
	}
	const settled = await run.flow('settle', round, {
		best: result.best,
		history: result.history,
		decision: `${decision.action}: ${decision.reason}`
	});
	const state = { bestCommit: result.best.commit, rounds: round };
	if (settled.error) return end('stopped', settled.error, state);
	const outcome = settled.outputs.outcome;
	const landed = z.looseObject({ landed: z.literal(true) }).safeParse(outcome).success;
	return end(landed ? 'landed' : 'review', decision.reason, { ...state, outcome });
}

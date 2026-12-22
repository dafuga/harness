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
	best: z.looseObject({ commit: z.string(), cases: z.array(z.unknown()).optional() }),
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
		waves: _waves,
		...page
	} = request;
	const built = builtinFactoryRoot();
	const started = deps.now();
	const elapsed = () => Math.round(deps.now() - started);
	const leftMs = () => maxMinutes * 60_000 - elapsed();
	let spent = 0;
	const flow = async (name: Flow, round: number, extra: Record<string, unknown>, wave = '') => {
		const outputs: Record<string, unknown> = {};
		const outDir = join(worktree, '.cache/harness/refine', page.page, `${wave}${name}-${round}`);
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
	return { flow, spent: () => spent, elapsed, leftMs, maxRounds };
}

type PageRun = ReturnType<typeof pageRun>;
type Measured = {
	result: z.infer<typeof roundSchema>;
	decision: z.infer<typeof decisionSchema>;
	rounds: number;
	/** The run itself failed, so nothing may be published. */
	stopped?: string;
};

/** Refine one wave of parts from `commit` until the factory is done with it. */
async function refineWave(
	run: PageRun,
	wave: { parts: string[]; name: string; commit: string; worktree: string },
	restore: RefineDeps['restore']
): Promise<Measured | { stopped: string }> {
	const { parts, commit } = wave;
	const flow = (name: Flow, round: number, extra: Record<string, unknown>) =>
		run.flow(name, round, { parts, commit, ...extra }, wave.name);
	const first = await flow('verify', 0, { best: null, history: [] });
	if (first.error) return { stopped: first.error };
	let result = roundSchema.parse(first.outputs['round-result']);
	let decision = decisionSchema.parse(first.outputs.decision);
	let rounds = 0;
	while (decision.action === 'again') {
		rounds++;
		const next = await flow('round', rounds, { best: result.best, history: result.history });
		if (next.error) {
			// A capture that ran out of time leaves the candidate checked out.
			await restore('', { worktree: wave.worktree, commit: result.best.commit });
			if (!capReached.test(next.error) && run.leftMs() > 0)
				return { result, decision, rounds, stopped: next.error };
			decision = { action: 'review', reason: 'A cap was reached at ' + next.error };
			break;
		}
		result = roundSchema.parse(next.outputs['round-result']);
		decision = decisionSchema.parse(next.outputs.decision);
	}
	return { result, decision, rounds };
}

/** Every wave is measured alone, so together they are only a result once all is measured again. */
function joinWaves(done: Measured[], last: Measured): Measured {
	const cases = done.flatMap(({ result }) => result.best.cases ?? []);
	const failed = done.filter(({ decision }) => decision.action !== 'land');
	return {
		result: {
			best: { commit: last.result.best.commit, cases },
			history: done.flatMap(({ result }) => result.history)
		},
		decision: {
			action: failed.length ? 'review' : 'land',
			reason: [...new Set(failed.map(({ decision }) => decision.reason))].join('; ')
		},
		rounds: done.reduce((sum, { rounds }) => sum + rounds, 0)
	};
}

/**
 * Refine a page's parts from small to large, the page last, until UIRefineFactory decides to
 * stop. Every choice is the factory's; this only repeats its flows and carries the best along.
 */
export async function refinePage(
	request: RefinePageRequest,
	deps: RefineDeps = { runFactory, now: () => performance.now(), restore: refineRestoreStyles }
): Promise<RefinePageResult> {
	const run = pageRun(request, deps);
	const { worktree, waves = [request.parts] } = request;
	const end = (
		status: RefinePageResult['status'],
		reason: string,
		state: Pick<RefinePageResult, 'bestCommit' | 'rounds' | 'outcome'>
	) => ({ status, reason, ...state, costUsd: run.spent(), elapsedMs: run.elapsed() });
	const done: Measured[] = [];
	let commit = request.commit;
	for (const [at, parts] of waves.entries()) {
		const name = waves.length > 1 ? `wave-${at + 1}-` : '';
		const wave = await refineWave(run, { parts, name, commit, worktree }, deps.restore);
		const rounds = done.reduce((sum, earlier) => sum + earlier.rounds, 0);
		if (!('result' in wave))
			return end('stopped', wave.stopped, { bestCommit: at ? commit : null, rounds });
		commit = wave.result.best.commit;
		if (wave.stopped)
			return end('stopped', wave.stopped, { bestCommit: commit, rounds: rounds + wave.rounds });
		done.push(wave);
	}
	let whole = done.length > 1 ? joinWaves(done, done[done.length - 1]) : done[0];
	if (done.length > 1 && whole.decision.action === 'land') {
		// A later wave can move an earlier part, so all parts are measured on the last commit.
		const all = await run.flow('verify', 0, { commit, best: null, history: [] }, 'all-');
		if (all.error) return end('stopped', all.error, { bestCommit: commit, rounds: whole.rounds });
		const { best } = roundSchema.parse(all.outputs['round-result']);
		const { action, reason } = decisionSchema.parse(all.outputs.decision);
		const decision = action === 'land' ? { action, reason } : { action: 'review' as const, reason };
		whole = { ...whole, result: { ...whole.result, best }, decision };
	}
	const { result, decision, rounds } = whole;
	const settled = await run.flow('settle', Math.min(rounds, run.maxRounds), {
		best: result.best,
		history: result.history,
		decision: `${decision.action}: ${decision.reason}`
	});
	const state = { bestCommit: result.best.commit, rounds };
	if (settled.error) return end('stopped', settled.error, state);
	const outcome = settled.outputs.outcome;
	const landed = z.looseObject({ landed: z.literal(true) }).safeParse(outcome).success;
	return end(landed ? 'landed' : 'review', decision.reason, { ...state, outcome });
}

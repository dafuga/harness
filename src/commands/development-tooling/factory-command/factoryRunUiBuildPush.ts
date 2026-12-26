import { ensureInitialLiveBuildReceipt } from './uiInitialBuildReceipt';
import type { FactoryJsonRecord as Row } from './factoryBuild.types';
import type { FactoryOutsideAdapter } from './factoryRun.types';
import type { FactoryRunContext, FactoryRunConfig } from './factoryRunRunner.types';
import { isDeepStrictEqual } from 'node:util';
import {
	initialTip,
	commitWave,
	completeWave,
	requireWave,
	uiWaveEvidence
} from './factoryRunUiWaveCommit';

const builds = new WeakMap<
	FactoryRunContext,
	{ initial: string; parts: Row[]; wave?: string; code?: unknown; child?: Row }
>();
const waveCommits = new WeakMap<FactoryRunContext, string>();

/** Return the trusted wave commit created by `land-wave` for this run, if any. */
export function uiBuildWaveCommit(ctx: FactoryRunContext): string | undefined {
	return waveCommits.get(ctx) ?? builds.get(ctx)?.wave;
}

function passed(ctx: FactoryRunContext, step: string) {
	return ctx.receipts.some((row) => row.stepId === step && row.status === 'passed');
}

function checkedParts(bag: Row, parts: Row[]) {
	const proof = uiWaveEvidence(bag);
	requireWave(
		proof.rows.every(({ part, path }) =>
			parts.some(
				(row) =>
					row.part === part &&
					row.target === path &&
					row.planSha256 === proof.planSha256 &&
					row.codeSha256 === proof.codeSha256
			)
		)
	);
	return proof;
}

function checkBenchmarkGate(ctx: FactoryRunContext) {
	if (ctx.receipts.some((row) => row.stepId === 'benchmark-page-and-modules')) {
		requireWave(passed(ctx, 'benchmark-page-and-modules'));
	}
}

async function commit(root: string, ctx: FactoryRunContext, step: string) {
	const { bag } = ctx;
	const build = builds.get(ctx);
	if (step === 'write-initial-receipt') {
		requireWave(!build);
		await ensureInitialLiveBuildReceipt(root, String(bag.name), bag);
		const initial = initialTip(root, bag);
		builds.set(ctx, { initial, parts: [] });
		return initial;
	}
	requireWave(
		build && passed(ctx, 'run-module-unit-tests') && passed(ctx, 'test-part-and-eye-review')
	);
	const proof = checkedParts(bag, build.parts);
	if (step === 'land-wave') {
		requireWave(!build.wave);
		build.code = proof.codeSha256;
		build.wave = await commitWave(root, bag, build.initial);
		waveCommits.set(ctx, build.wave);
		return build.wave;
	}
	requireWave(step === 'finish-build' && build.wave);
	requireWave(passed(ctx, 'land-wave') && passed(ctx, 'run-test-factory'));
	checkBenchmarkGate(ctx);
	requireWave(
		build.code === proof.codeSha256 &&
			build.child?.codeSha256 === build.code &&
			isDeepStrictEqual(build.child, bag['test-factory-result'])
	);
	return completeWave(root, bag, build.wave);
}

function record(ctx: FactoryRunContext, step: string, key: string, result: Row) {
	const build = builds.get(ctx);
	if (build && result.ok === true && result.passed === true) {
		if (step === 'test-part-and-eye-review' && key === 'part-tester:run')
			build.parts.push(globalThis.structuredClone(result));
		if (step === 'run-test-factory' && key === 'test-factory:invoke' && build.wave)
			build.child = globalThis.structuredClone(result);
	}
}

export function buildStepAdapter(
	{ cfg, root }: { cfg: FactoryRunConfig; root?: string },
	ctx: FactoryRunContext,
	step: string,
	next: FactoryOutsideAdapter
) {
	return cfg.spec.name === 'UIBuildFactory' && !cfg.mock && root && ctx.bag.planCommit
		? uiBuildAdapter(root, ctx, step, next)
		: next;
}

export function uiBuildAdapter(
	root: string,
	ctx: FactoryRunContext,
	step: string,
	next: FactoryOutsideAdapter
): FactoryOutsideAdapter {
	return async (family, action, req) => {
		const key = family + ':' + action;
		if (key === 'git:push-branch') {
			requireWave(
				req.branch === 'build/' + ctx.bag.item &&
					req.ref === undefined &&
					(req.remote ?? 'origin') === 'origin'
			);
			const expectedCommit = await commit(root, ctx, step);
			if (ctx.bag['no-publish'] === true || ctx.bag['--no-publish'] === true)
				return { ok: true, branch: req.branch, pushed: false };
			return next(family, action, { branch: req.branch, remote: 'origin', expectedCommit });
		}
		const result = await next(family, action, req);
		record(ctx, step, key, result);
		return result;
	};
}

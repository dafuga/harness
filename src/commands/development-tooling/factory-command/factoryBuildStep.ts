// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMuseModel, type FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import type {
	FactoryBuildModelCall,
	FactoryJudgeRowVerdict,
	FactoryRowSamples,
	FactoryStepBuildContext,
	FactoryStepBuildOutcome,
	FactoryStepReply as StepReply,
	FactoryStepJudgement
} from './factoryBuild.types';
import { compileStepCode } from './factoryBuildCode';
import { buildFactoryTaskPrompt, sortFactoryBuildFailure } from './factoryBuildJudge';
import {
	buildCodeRetryPrompt,
	codeSchema,
	isPaidInMockError,
	looseMuseCodeSchema,
	normalizeStepReply,
	shouldRetryMuseCodeError
} from './factoryBuildNormalize';
import { judgeFactoryStep } from './factoryBuildRows';
import type { FactoryPlannedPart } from './factoryPlan.types';
import { publishBuiltFactoryPart } from './factoryPlanRegistry';

const MAX_MUSE_SCHEMA_RETRIES = 2;

function promptOptions(ctx: FactoryStepBuildContext) {
	return { upstreamOutputs: ctx.upstreamOutputs, outsideActions: ctx.outsideActions };
}

function retryPrompt(ctx: FactoryStepBuildContext, code: string, failed: FactoryJudgeRowVerdict[]) {
	return [
		buildFactoryTaskPrompt(ctx.part, promptOptions(ctx)),
		`Your previous code failed these rows:\n${failed.map((v) => `- ${v.rowId}: ${v.reason}`).join('\n')}`,
		`Previous code:\n${code}`
	].join('\n');
}

function validateReply(reply: StepReply, calls: FactoryBuildModelCall[]) {
	if (reply.code.trim() === '') {
		return { code: '', calls, problem: 'no-code: the model reply held no code' };
	}
	const compiled = compileStepCode(reply.code);
	return compiled.ok
		? { ...reply, calls }
		: { ...reply, calls, problem: `does-not-compile: ${compiled.error}` };
}

async function callForCodeOnce(
	ctx: FactoryStepBuildContext,
	request: Omit<FactoryBuildModelCall, 'costUsd' | 'paid'>,
	prompt: string,
	muse: boolean
) {
	const res = await ctx.caller({
		...request,
		prompt,
		schema: muse ? looseMuseCodeSchema : codeSchema,
		maxBudgetUsd: Math.max(0.01, ctx.budgetUsd * 0.15)
	});
	return {
		call: { ...request, costUsd: res.costUsd, paid: ctx.paid },
		reply: normalizeStepReply(res.data)
	};
}

function nextPromptOnError(error: unknown, basePrompt: string, muse: boolean, hasMore: boolean) {
	if (isPaidInMockError(error)) throw error;
	const detail = error instanceof Error ? error.message : String(error);
	const problem = `model-error: ${detail}`;
	const retry = shouldRetryMuseCodeError(error, muse, hasMore)
		? buildCodeRetryPrompt(basePrompt, detail)
		: undefined;
	return { problem, retry };
}

/** Step 2: ladder rung writes the code; an empty reply, schema error, or syntax error fails the attempt. */
async function produceStepCode(
	ctx: FactoryStepBuildContext,
	rung: FactoryAiLadderRung,
	attempt: 1 | 2,
	previous?: { code: string; failed: FactoryJudgeRowVerdict[] }
): Promise<StepReply & { problem?: string; calls: FactoryBuildModelCall[] }> {
	const request = {
		role: attempt === 1 ? ('code' as const) : ('retry' as const),
		unitId: ctx.part.unitId,
		model: rung.model,
		effort: rung.effort
	};
	const basePrompt = previous
		? retryPrompt(ctx, previous.code, previous.failed)
		: buildFactoryTaskPrompt(ctx.part, promptOptions(ctx));
	const muse = isMuseModel(rung.model);
	const maxSchemaTries = muse ? MAX_MUSE_SCHEMA_RETRIES + 1 : 1;
	const calls: FactoryBuildModelCall[] = [];
	let currentPrompt = basePrompt;
	let lastProblem = 'no-code: the model reply held no code';
	for (let schemaTry = 1; schemaTry <= maxSchemaTries; schemaTry += 1) {
		const hasMore = schemaTry < maxSchemaTries;
		try {
			const { call, reply } = await callForCodeOnce(ctx, request, currentPrompt, muse);
			calls.push(call);
			if (reply) return validateReply(reply, calls);
			if (!muse || !hasMore) return { code: '', calls, problem: lastProblem };
			currentPrompt = buildCodeRetryPrompt(basePrompt, lastProblem);
		} catch (error) {
			const next = nextPromptOnError(error, basePrompt, muse, hasMore);
			lastProblem = next.problem;
			if (!next.retry) return { code: '', calls, problem: lastProblem };
			currentPrompt = next.retry;
		}
	}
	return { code: '', calls, problem: lastProblem };
}

function failAll(part: FactoryPlannedPart, reason: string): FactoryStepJudgement {
	const verdicts = part.judgeRows.map((row) => ({
		rowId: row.id,
		lane: row.lane,
		passed: false,
		reason
	}));
	return { verdicts, workload: { durationMs: 0, memoryBytes: 0, gated: false } };
}

/** Step 4: one try and one retry with the failing rows; never a third attempt. */
async function runStepAttempts(ctx: FactoryStepBuildContext) {
	const modelCalls: FactoryBuildModelCall[] = [];
	let previous: { code: string; failed: FactoryJudgeRowVerdict[] } | undefined;
	let code = '';
	let samples: FactoryRowSamples | undefined;
	let judged = failAll(ctx.part, 'not attempted');
	let attempts = 0;
	for (const turn of [1, 2] as const) {
		attempts = turn;
		const rung = ctx.modelLadder[Math.min(turn - 1, ctx.modelLadder.length - 1)];
		const produced = await produceStepCode(ctx, rung, turn, previous);
		modelCalls.push(...produced.calls);
		code = produced.code;
		samples = produced.samples;
		judged = produced.problem
			? failAll(ctx.part, produced.problem)
			: await judgeFactoryStep(ctx.part, code, {
					samples,
					upstreamOutputs: ctx.upstreamOutputs,
					outsideActions: ctx.outsideActions
				});
		const failed = judged.verdicts.filter((v) => !v.passed);
		if (failed.length === 0) break;
		previous = { code, failed };
	}
	return { modelCalls, attempts, code, samples, judged };
}

/** The values each row ran with, kept for review: the model's own or the placeholders used. */
function rowSamples(
	part: FactoryPlannedPart,
	judged: FactoryStepJudgement,
	written?: FactoryRowSamples
) {
	const used = Object.fromEntries(judged.verdicts.map((v) => [v.rowId, v.sample]));
	return Object.fromEntries(
		part.judgeRows.map((row) => [row.id, used[row.id] ?? written?.[row.id] ?? {}])
	);
}

function writeStepFiles(
	outDir: string,
	part: FactoryPlannedPart,
	code: string,
	samples: FactoryRowSamples
) {
	const stepDir = join(outDir, 'steps', part.stepId);
	mkdirSync(stepDir, { recursive: true });
	const modulePath = join(stepDir, `${part.stepId}.ts`);
	const judgeRowsPath = join(stepDir, 'judge-rows.json');
	writeFileSync(modulePath, code);
	const samplesPath = join(stepDir, 'samples.json');
	writeFileSync(judgeRowsPath, `${JSON.stringify(part.judgeRows, null, '\t')}\n`);
	writeFileSync(samplesPath, `${JSON.stringify(samples, null, '\t')}\n`);
	return { modulePath, judgeRowsPath, samplesPath };
}

/** Write, judge and retry one part; a second failure opens one tracker item. */
export async function buildSingleStep(
	ctx: FactoryStepBuildContext
): Promise<FactoryStepBuildOutcome> {
	const startedAt = Date.now();
	const run = await runStepAttempts(ctx);
	const samples = rowSamples(ctx.part, run.judged, run.samples);
	const paths = writeStepFiles(ctx.outDir, ctx.part, run.code, samples);
	const failedRow = run.judged.verdicts.find((v) => !v.passed);
	const step = {
		wave: ctx.wave,
		name: ctx.part.name,
		stepId: ctx.part.stepId,
		unitId: ctx.part.unitId,
		attempts: run.attempts,
		costUsd: run.modelCalls.reduce((sum, call) => sum + call.costUsd, 0),
		startedAt,
		finishedAt: Date.now(),
		lanes: [...new Set(ctx.part.judgeRows.map((row) => row.lane))],
		verdicts: run.judged.verdicts,
		workload: run.judged.workload,
		...paths
	};
	if (!failedRow) {
		publishBuiltFactoryPart(
			join(ctx.root, 'harness.build.registry.json'),
			ctx.factoryName,
			ctx.part
		);
		return {
			modelCalls: run.modelCalls,
			step: { ...step, status: 'passed', publishedToRegistry: true },
			sampleOutputs: run.judged.sampleOutputs
		};
	}
	const issue = await ctx.issueOpener.open(
		`Factory ${ctx.factoryName} part ${ctx.part.stepId} failed twice`,
		`Row ${failedRow.rowId} (${failedRow.lane}): ${failedRow.reason}. Code: ${paths.modulePath}`
	);
	const failureSort = sortFactoryBuildFailure(failedRow.lane);
	const failed = {
		...step,
		status: 'failed' as const,
		failedLane: failedRow.lane,
		publishedToRegistry: false
	};
	return { modelCalls: run.modelCalls, step: { ...failed, failureSort, issue } };
}

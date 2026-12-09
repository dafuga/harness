// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { factoryAiModelConfig } from '../../../configs/agents-providers/factoryAiModelConfig';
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
import { judgeFactoryStep } from './factoryBuildRows';
import type { FactoryPlannedPart } from './factoryPlan.types';
import { publishBuiltFactoryPart } from './factoryPlanRegistry';

const codeSchema = z.object({
	code: z.string(),
	samples: z.record(z.string(), z.record(z.string(), z.unknown())).optional()
});

function retryPrompt(ctx: FactoryStepBuildContext, code: string, failed: FactoryJudgeRowVerdict[]) {
	return [
		buildFactoryTaskPrompt(ctx.part),
		`Your previous code failed these rows:\n${failed.map((v) => `- ${v.rowId}: ${v.reason}`).join('\n')}`,
		`Previous code:\n${code}`
	].join('\n');
}

/** Step 2: Sonnet 5.5 high writes the code; an empty reply or a syntax error fails the attempt. */
async function produceStepCode(
	ctx: FactoryStepBuildContext,
	attempt: 1 | 2,
	previous?: { code: string; failed: FactoryJudgeRowVerdict[] }
): Promise<StepReply & { problem?: string; call: FactoryBuildModelCall }> {
	const { model, effort } = factoryAiModelConfig;
	const request = {
		role: attempt === 1 ? ('code' as const) : ('retry' as const),
		unitId: ctx.part.unitId,
		model,
		effort
	};
	const res = await ctx.caller({
		...request,
		prompt: previous
			? retryPrompt(ctx, previous.code, previous.failed)
			: buildFactoryTaskPrompt(ctx.part),
		schema: codeSchema,
		maxBudgetUsd: Math.max(0.01, ctx.budgetUsd * 0.15)
	});
	const call = { ...request, costUsd: res.costUsd, paid: ctx.paid };
	const parsed = codeSchema.safeParse(res.data);
	const code = parsed.success ? parsed.data.code : '';
	const samples = parsed.success ? parsed.data.samples : undefined;
	if (code.trim() === '') return { code, call, problem: 'no-code: the model reply held no code' };
	const compiled = compileStepCode(code);
	return compiled.ok
		? { code, samples, call }
		: { code, samples, call, problem: `does-not-compile: ${compiled.error}` };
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
		const produced = await produceStepCode(ctx, turn, previous);
		modelCalls.push(produced.call);
		code = produced.code;
		samples = produced.samples;
		judged = produced.problem
			? failAll(ctx.part, produced.problem)
			: await judgeFactoryStep(ctx.part, code, { samples });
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
			step: { ...step, status: 'passed', publishedToRegistry: true }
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

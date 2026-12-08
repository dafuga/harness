// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type {
	FactoryBuiltStepResult,
	FactoryStepBuildContext,
	FactoryToolFixItem
} from './factoryBuild.types';
import {
	buildFactoryTaskPrompt,
	judgeFactoryStep,
	sortFactoryBuildFailure
} from './factoryBuildJudge';
import type { FactoryPlannedPart } from './factoryPlan.types';
import { publishBuiltFactoryPart } from './factoryPlanRegistry';

const codeSchema = z.object({ code: z.string() });
const contradictionSchema = z.object({ contradictsDesign: z.boolean(), reason: z.string() });

function mockStepCode(part: FactoryPlannedPart): string {
	return [
		`// Generated offline mock module for ${part.unitId} (${part.unitKind})`,
		`export function execute${part.name}(input: Record<string, unknown>) {`,
		`\treturn { stepId: '${part.stepId}', ok: true, input };`,
		'}',
		''
	].join('\n');
}

async function reviewContradiction(
	ctx: FactoryStepBuildContext,
	rowId: string,
	code: string
): Promise<{ costUsd: number; paidCalls: number; toolFixItem?: FactoryToolFixItem }> {
	if (ctx.mock || !ctx.caller) return { costUsd: 0, paidCalls: 0 };
	const res = await ctx.caller({
		role: 'contradiction-review',
		model: 'claude-haiku-5-5',
		effort: 'max',
		prompt: [
			`Decide if failing judge row "${rowId}" contradicts the approved factory.json.`,
			`Approved design:\n${ctx.specJson}`,
			`Produced code:\n${code}`
		].join('\n'),
		schema: contradictionSchema,
		maxBudgetUsd: Math.max(0.01, ctx.budgetUsd * 0.1)
	});
	const data = res.data as { contradictsDesign?: boolean; reason?: string } | undefined;
	if (!data?.contradictsDesign) return { costUsd: res.costUsd, paidCalls: 1 };
	return {
		costUsd: res.costUsd,
		paidCalls: 1,
		toolFixItem: {
			target: 'plan-writer',
			unitId: ctx.part.unitId,
			rowId,
			reason: data.reason ?? 'Judge row contradicts approved factory.json.',
			model: 'claude-haiku-5-5',
			effort: 'max',
			openedAt: new Date().toISOString()
		}
	};
}

async function produceStepCode(
	ctx: FactoryStepBuildContext,
	attempt: 1 | 2
): Promise<{ code: string; costUsd: number; paidCalls: number }> {
	if (ctx.mock || !ctx.caller) return { code: mockStepCode(ctx.part), costUsd: 0, paidCalls: 0 };
	const res = await ctx.caller({
		role: attempt === 1 ? 'code' : 'retry',
		unitId: ctx.part.unitId,
		model: 'claude-haiku-5-5',
		effort: 'max',
		prompt: buildFactoryTaskPrompt(ctx.part),
		schema: codeSchema,
		maxBudgetUsd: Math.max(0.01, ctx.budgetUsd * 0.15)
	});
	const data = res.data as { code?: string } | undefined;
	return { code: data?.code ?? mockStepCode(ctx.part), costUsd: res.costUsd, paidCalls: 1 };
}

function writeStepFiles(outDir: string, part: FactoryPlannedPart, code: string) {
	const stepDir = join(outDir, 'steps', part.stepId);
	mkdirSync(stepDir, { recursive: true });
	const modulePath = join(stepDir, `${part.stepId}.ts`);
	const judgeRowsPath = join(stepDir, 'judge-rows.json');
	writeFileSync(modulePath, code);
	writeFileSync(judgeRowsPath, `${JSON.stringify(part.judgeRows, null, '\t')}\n`);
	return { modulePath, judgeRowsPath };
}

async function runStepAttempts(ctx: FactoryStepBuildContext) {
	let costUsd = 0;
	let paidCalls = 0;
	let attempts = 0;
	let code = '';
	let judged = judgeFactoryStep(ctx.part, ctx.injectFailure);
	for (const turn of [1, 2] as const) {
		attempts = turn;
		const produced = await produceStepCode(ctx, turn);
		code = produced.code;
		costUsd += produced.costUsd;
		paidCalls += produced.paidCalls;
		judged = judgeFactoryStep(ctx.part, ctx.injectFailure);
		if (judged.verdicts.every((v) => v.passed)) break;
	}
	return { costUsd, paidCalls, attempts, code, judged };
}

/** Build, judge (1 turn + 1 retry), and land or sort a single factory step. */
export async function buildSingleStep(
	ctx: FactoryStepBuildContext
): Promise<{ step: FactoryBuiltStepResult; costUsd: number; paidCalls: number }> {
	const run = await runStepAttempts(ctx);
	let { costUsd, paidCalls } = run;
	const { modulePath, judgeRowsPath } = writeStepFiles(ctx.outDir, ctx.part, run.code);
	const failedRow = run.judged.verdicts.find((v) => !v.passed);
	const base = {
		wave: ctx.wave,
		name: ctx.part.name,
		stepId: ctx.part.stepId,
		unitId: ctx.part.unitId,
		attempts: run.attempts,
		lanes: [...new Set(ctx.part.judgeRows.map((row) => row.lane))],
		verdicts: run.judged.verdicts,
		workload: run.judged.workload,
		modulePath,
		judgeRowsPath
	};
	if (!failedRow) {
		publishBuiltFactoryPart(
			join(ctx.root, 'harness.build.registry.json'),
			ctx.factoryName,
			ctx.part
		);
		return { costUsd, paidCalls, step: { ...base, status: 'passed', publishedToRegistry: true } };
	}
	const review = await reviewContradiction(ctx, failedRow.rowId, run.code);
	costUsd += review.costUsd;
	paidCalls += review.paidCalls;
	return {
		costUsd,
		paidCalls,
		step: {
			...base,
			status: 'failed',
			failedLane: failedRow.lane,
			publishedToRegistry: false,
			toolFixItem: review.toolFixItem,
			failureSort: review.toolFixItem ? undefined : sortFactoryBuildFailure(failedRow.lane)
		}
	};
}

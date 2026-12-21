// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type {
	FactoryBuildReceipt,
	FactoryBuildStatusStore,
	FactoryRowSamples,
	FactoryStepBuildContext,
	FactoryStepBuildOutcome,
	FactoryStepJudgement
} from './factoryBuild.types';
import { compileStepCode } from './factoryBuildCode';
import { readJudgeCases } from './factoryBuildRowCases';
import { judgeFactoryStep } from './factoryBuildRows';
import type { FactoryPlannedPart } from './factoryPlan.types';
import { publishBuiltFactoryPart } from './factoryPlanRegistry';

function statusFile(root: string): string {
	return join(root, 'output', 'built-factories', 'status.json');
}

function readStore(root: string): FactoryBuildStatusStore {
	const file = statusFile(root);
	if (!existsSync(file)) return { schemaVersion: 1, factoriesBuilt: [] };
	const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<FactoryBuildStatusStore>;
	return { schemaVersion: 1, factoriesBuilt: parsed.factoriesBuilt ?? [] };
}

/** Record a completed factory build so #899's status view includes factories. */
export function recordBuiltFactory(root: string, factoryName: string): number {
	const store = readStore(root);
	if (!store.factoriesBuilt.includes(factoryName)) {
		store.factoriesBuilt.push(factoryName);
		store.factoriesBuilt.sort();
	}
	const file = statusFile(root);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, `${JSON.stringify(store, null, '\t')}\n`);
	return store.factoriesBuilt.length;
}

/** Read the total number of built factories for #899's build status view. */
export function readBuiltFactoriesCount(root: string): number {
	return readStore(root).factoriesBuilt.length;
}

/** Summarize cost and paid-call totals for the build sheet and receipt. */
export function summarizeBuildRun(
	mock: boolean,
	status: FactoryBuildReceipt['status'],
	steps: FactoryBuildReceipt['steps'],
	modelCalls: FactoryBuildReceipt['modelCalls']
) {
	return {
		mode: mock ? ('MOCK' as const) : ('LIVE' as const),
		status,
		costUsd: modelCalls.reduce((sum, call) => sum + call.costUsd, 0),
		paidCalls: modelCalls.filter((call) => call.paid).length,
		steps
	};
}

/** Write the final build receipt JSON to disk and return it with its path. */
export function writeBuildReceipt(
	outDir: string,
	receipt: Omit<FactoryBuildReceipt, 'receiptPath'>
): FactoryBuildReceipt {
	const receiptPath = join(outDir, 'receipt.json');
	const full: FactoryBuildReceipt = { ...receipt, receiptPath };
	writeFileSync(receiptPath, `${JSON.stringify(full, null, '\t')}\n`);
	return full;
}

/** The values each row ran with, kept for review: the model's own or the placeholders used. */
export function rowSamples(
	part: FactoryPlannedPart,
	judged: FactoryStepJudgement,
	written?: FactoryRowSamples
) {
	const used = Object.fromEntries(judged.verdicts.map((v) => [v.rowId, v.sample]));
	return Object.fromEntries(
		part.judgeRows.map((row) => [row.id, used[row.id] ?? written?.[row.id] ?? {}])
	);
}

/** Persist a built step's code, judge rows, and sample inputs. */
export function writeStepFiles(
	outDir: string,
	part: FactoryPlannedPart,
	code: string,
	samples: FactoryRowSamples
) {
	const stepDir = join(outDir, 'steps', part.stepId);
	mkdirSync(stepDir, { recursive: true });
	const modulePath = join(stepDir, `${part.stepId}.ts`);
	const codeSha256 = createHash('sha256').update(code).digest('hex');
	const judgeRowsPath = join(stepDir, 'judge-rows.json');
	writeFileSync(modulePath, code);
	const samplesPath = join(stepDir, 'samples.json');
	writeFileSync(judgeRowsPath, `${JSON.stringify(part.judgeRows, null, '\t')}\n`);
	writeFileSync(samplesPath, `${JSON.stringify(samples, null, '\t')}\n`);
	return { modulePath, codeSha256, judgeRowsPath, samplesPath };
}

/** Reuse a previously passing step on disk when resuming a build. */
export async function tryReusePassedStep(
	ctx: FactoryStepBuildContext,
	startedAt: number
): Promise<FactoryStepBuildOutcome | undefined> {
	if (!ctx.resume) return undefined;
	const stepDir = join(ctx.outDir, 'steps', ctx.part.stepId);
	const modulePath = join(stepDir, `${ctx.part.stepId}.ts`);
	const samplesPath = join(stepDir, 'samples.json');
	if (!existsSync(modulePath) || !existsSync(samplesPath)) return undefined;
	const code = readFileSync(modulePath, 'utf8');
	if (!compileStepCode(code).ok) return undefined;
	let written: FactoryRowSamples | undefined;
	try {
		written = JSON.parse(readFileSync(samplesPath, 'utf8')) as FactoryRowSamples;
	} catch {
		return undefined;
	}
	const cases = readJudgeCases(ctx.outDir, ctx.part.stepId);
	const judged = await judgeFactoryStep(ctx.part, code, { samples: written, cases });
	if (judged.verdicts.some((v) => !v.passed)) return undefined;
	const samples = rowSamples(ctx.part, judged, written);
	const paths = writeStepFiles(ctx.outDir, ctx.part, code, samples);
	publishBuiltFactoryPart(join(ctx.root, 'harness.build.registry.json'), ctx.factoryName, ctx.part);
	return {
		modelCalls: [],
		step: {
			wave: ctx.wave,
			name: ctx.part.name,
			stepId: ctx.part.stepId,
			unitId: ctx.part.unitId,
			attempts: 0,
			costUsd: 0,
			startedAt,
			finishedAt: Date.now(),
			lanes: [...new Set(ctx.part.judgeRows.map((row) => row.lane))],
			verdicts: judged.verdicts,
			workload: judged.workload,
			...paths,
			status: 'passed',
			publishedToRegistry: true
		}
	};
}

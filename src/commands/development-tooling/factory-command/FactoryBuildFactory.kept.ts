import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryBuiltStepResult,
	FactoryStepBuildContext,
	FactoryStepBuildOutcome
} from './factoryBuild.types';
import { computeDependencyWaves } from './factoryBuildJudge';
import { buildSingleStep } from './factoryBuildStep';
import { missingValues, readJudgeCases } from './FactoryBuildFactory.values';
import type { FactoryPlannedPart } from './factoryPlan.types';

const listFile = 'scripts/shared-checks/unvaluedSteps.json';
// Main has no list until the first batch lands; the batch branch has it.
const bases = ['origin/main', 'origin/hub-finish-batch'];

interface BuildPlace {
	root: string;
	factoryName: string;
	outDir: string;
}

function readAt(root: string, ref: string, path: string): string | undefined {
	try {
		return execFileSync('git', ['show', `${ref}:${path}`], {
			cwd: root,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			maxBuffer: 64 * 1024 * 1024
		});
	} catch {
		return undefined;
	}
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** What the step promises and how it is judged; notes about coverage do not change a step. */
const promise = (part: FactoryPlannedPart) =>
	sha256(JSON.stringify([part.contract, part.judgeRows]));

/** Why an old step without expected values may not stay as it is; undefined when it may. */
export function keepProblem(place: BuildPlace, part: FactoryPlannedPart): string | undefined {
	const { root, factoryName, outDir } = place;
	const { stepId } = part;
	const base = bases.find((ref) => readAt(root, ref, listFile) !== undefined);
	if (!base) return 'the base branch has no list of steps without values';
	const listed = JSON.parse(readAt(root, base, listFile) ?? '[]') as string[];
	if (!listed.includes(`${factoryName}/${stepId}`)) return `it is not on the list of ${base}`;
	const plan = readAt(root, base, `output/build-plans/factories/${factoryName}/plan.json`);
	const { parts } = JSON.parse(plan ?? '{"parts":[]}') as { parts: FactoryPlannedPart[] };
	const old = parts.find((item) => item.stepId === stepId);
	if (!old || promise(old) !== promise(part)) return `its contract differs from ${base}`;
	const file = join(outDir, 'steps', stepId, `${stepId}.ts`);
	const code = readAt(root, base, relative(root, file));
	if (
		code === undefined ||
		!existsSync(file) ||
		sha256(code) !== sha256(readFileSync(file, 'utf8'))
	)
		return `its code differs from ${base}`;
	return undefined;
}

/** A live build starts only when each step has exact values or is an unchanged, listed old one. */
export function buildWaves(parts: FactoryPlannedPart[], place: BuildPlace, live: boolean) {
	const open = parts.flatMap((part) => {
		const problem = missingValues(part, readJudgeCases(place.outDir, part.stepId));
		const refused = problem && keepProblem(place, part);
		return refused ? [`${part.stepId}: ${problem}, and ${refused}`] : [];
	});
	if (live && open.length) throw new ExpectedCliError(`Cannot judge values. ${open.join('; ')}.`);
	return computeDependencyWaves(parts);
}

function keptStep(ctx: FactoryStepBuildContext): FactoryBuiltStepResult {
	const { stepId, name, unitId, judgeRows } = ctx.part;
	const dir = join(ctx.outDir, 'steps', stepId);
	const modulePath = join(dir, `${stepId}.ts`);
	const now = Date.now();
	return {
		wave: ctx.wave,
		name,
		stepId,
		unitId,
		status: 'no-expected-values',
		attempts: 0,
		costUsd: 0,
		startedAt: now,
		finishedAt: now,
		lanes: [...new Set(judgeRows.map((row) => row.lane))],
		verdicts: [],
		workload: { durationMs: 0, memoryBytes: 0, gated: false },
		modulePath,
		codeSha256: sha256(readFileSync(modulePath, 'utf8')),
		judgeRowsPath: join(dir, 'judge-rows.json'),
		samplesPath: join(dir, 'samples.json'),
		publishedToRegistry: false
	};
}

/** Build a step, or leave an unchanged, listed old one exactly as it is: no model, no file. */
export async function buildOrKeepStep(
	ctx: FactoryStepBuildContext
): Promise<FactoryStepBuildOutcome> {
	const unvalued = missingValues(ctx.part, readJudgeCases(ctx.outDir, ctx.part.stepId));
	return unvalued && !keepProblem(ctx, ctx.part)
		? { step: keptStep(ctx), modelCalls: [] }
		: buildSingleStep(ctx);
}

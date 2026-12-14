import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FactoryJudgeRowVerdict } from './factoryBuild.types';
import { judgeFactoryStep } from './factoryBuildRows';
import type { FactoryPlanReceipt } from './factoryPlan.types';

export interface ReplayJudgePartResult {
	stepId: string;
	unitId: string;
	codePath: string;
	passed: boolean;
	verdicts: FactoryJudgeRowVerdict[];
}

export interface ReplayJudgeResult {
	name: string;
	outDir: string;
	planPath: string;
	passed: boolean;
	parts: ReplayJudgePartResult[];
}

export interface ReplayJudgeOptions {
	root: string;
	outDir?: string;
	planPath?: string;
	designPath?: string;
}

/**
 * Re-run the exact factory step judge on already-generated or repaired step files
 * on disk with zero model calls and zero edits to rows or source files.
 */
export async function replayJudgeBuiltFactory(
	name: string,
	options: ReplayJudgeOptions
): Promise<ReplayJudgeResult> {
	const root = resolve(options.root);
	const outDir = resolve(root, options.outDir ?? join('output', 'built-factories', name));
	const planPath = resolve(root, options.planPath ?? join('output', 'build-plans', 'factories', name, 'plan.json'));
	const designPath = resolve(root, options.designPath ?? join('designs', 'factories', name, 'factory.json'));
	if (!existsSync(planPath)) throw new Error(`Plan file not found: ${planPath}`);
	const plan = JSON.parse(readFileSync(planPath, 'utf8')) as FactoryPlanReceipt;
	const outsideByStep = new Map<string, string[]>();
	if (existsSync(designPath)) {
		const design = JSON.parse(readFileSync(designPath, 'utf8')) as {
			steps?: Array<{ id: string; outsideActions?: string[] }>;
		};
		for (const step of design.steps ?? []) {
			if (Array.isArray(step.outsideActions)) outsideByStep.set(step.id, step.outsideActions);
		}
	}
	const parts: ReplayJudgePartResult[] = [];
	for (const part of plan.parts) {
		const stepDir = join(outDir, 'steps', part.stepId);
		const codePath = join(stepDir, `${part.stepId}.ts`);
		if (!existsSync(codePath)) {
			throw new Error(`Built step file not found: ${codePath}`);
		}
		const code = readFileSync(codePath, 'utf8');
		const samplesPath = join(stepDir, 'samples.json');
		const samples = existsSync(samplesPath)
			? (JSON.parse(readFileSync(samplesPath, 'utf8')) as Record<string, Record<string, unknown>>)
			: undefined;
		const judged = await judgeFactoryStep(part, code, {
			samples,
			outsideActions: outsideByStep.get(part.stepId)
		});
		parts.push({
			stepId: part.stepId,
			unitId: part.unitId,
			codePath,
			passed: judged.verdicts.every((v) => v.passed),
			verdicts: judged.verdicts
		});
	}
	return {
		name,
		outDir,
		planPath,
		passed: parts.every((p) => p.passed),
		parts
	};
}

import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { missingValues, readJudgeCases } from './factoryBuildRowCases';
import { judgeFactoryStep } from './factoryBuildRows';
import type { FactoryPlanReceipt, FactoryPlannedPart } from './factoryPlan.types';
import type { FactoryRowSamples } from './factoryBuild.types';

function readPlan(name: string, path: string) {
	const plan = JSON.parse(readFileSync(path, 'utf8')) as FactoryPlanReceipt;
	if (plan?.name !== name || !Array.isArray(plan.parts) || !plan.parts.length)
		throw new ExpectedCliError('Invalid factory replay plan.');
	checkSteps(plan.parts);
	return plan.parts;
}

function checkSteps(parts: FactoryPlannedPart[]) {
	const seen = new Set<string>();
	for (const part of parts) {
		if (
			!part ||
			typeof part.stepId !== 'string' ||
			!/^\w[\w.-]*$/.test(part.stepId) ||
			seen.has(part.stepId) ||
			!Array.isArray(part.judgeRows) ||
			!part.judgeRows.length
		)
			throw new ExpectedCliError('Invalid factory replay plan step or missing judge rows.');
		seen.add(part.stepId);
	}
}

function outsideActions(path: string, explicit: boolean) {
	const actions = new Map<string, string[]>();
	if (!explicit && !existsSync(path)) return actions;
	const design = JSON.parse(readFileSync(path, 'utf8')) as {
		steps: { id: string; outsideActions?: string[] }[];
	};
	for (const step of design.steps) {
		if (step.outsideActions) actions.set(step.id, step.outsideActions);
	}
	return actions;
}

function readStep(outDir: string, file: string) {
	const path = realpathSync(file);
	const rel = relative(realpathSync(outDir), path);
	if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel))
		throw new ExpectedCliError('Step file outside the replay folder.');
	return readFileSync(path, 'utf8');
}

export type ReplayStepStatus = 'passed' | 'failed' | 'no-expected-values';

/** A wrong value outranks a missing one; only neither is a pass. */
function stepStatus(failed: boolean, unvalued: boolean): ReplayStepStatus {
	if (failed) return 'failed';
	return unvalued ? 'no-expected-values' : 'passed';
}

async function replay(outDir: string, part: FactoryPlannedPart, actions?: string[]) {
	const { stepId, unitId } = part;
	const dir = join(outDir, 'steps', stepId);
	const codePath = join(dir, stepId + '.ts');
	const code = readStep(outDir, codePath);
	const samplePath = join(dir, 'samples.json');
	const samples = existsSync(samplePath)
		? (JSON.parse(readStep(outDir, samplePath)) as FactoryRowSamples)
		: undefined;
	const cases = readJudgeCases(outDir, stepId);
	const judged = await judgeFactoryStep(part, code, { samples, cases, outsideActions: actions });
	const verdicts = judged.verdicts.map(({ rowId, lane, passed, reason }) => ({
		rowId,
		lane,
		passed,
		reason
	}));
	const missing = missingValues(part, cases);
	const failed = !verdicts.length || verdicts.some((row) => !row.passed);
	const status = stepStatus(failed, !!missing);
	return { stepId, unitId, codePath, status, passed: status === 'passed', missing, verdicts };
}

/** Judge existing local steps with saved samples, without a build, model, or publication. */
export async function replayJudgeBuiltFactory(
	name: string,
	options: { root: string; outDir?: string; planPath?: string; designPath?: string }
) {
	if (!/^[A-Za-z0-9][\w.-]*$/.test(name)) throw new ExpectedCliError('Invalid factory name.');
	const { root } = options;
	const outDir = resolve(root, options.outDir ?? join('output', 'built-factories', name));
	const planPath = resolve(
		root,
		options.planPath ?? join('output', 'build-plans', 'factories', name, 'plan.json')
	);
	const designPath = resolve(
		root,
		options.designPath ?? join('designs', 'factories', name, 'factory.json')
	);
	const planned = readPlan(name, planPath);
	const actions = outsideActions(designPath, options.designPath !== undefined);
	const parts: Awaited<ReturnType<typeof replay>>[] = [];
	for (const part of planned) parts.push(await replay(outDir, part, actions.get(part.stepId)));
	const count = (status: ReplayStepStatus) => parts.filter((part) => part.status === status).length;
	const counts = {
		passed: count('passed'),
		failed: count('failed'),
		noExpectedValues: count('no-expected-values')
	};
	const status = stepStatus(counts.failed > 0, counts.noExpectedValues > 0);
	return { name, outDir, planPath, status, passed: status === 'passed', counts, parts };
}

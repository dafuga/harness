// @harness-uid u_kw7hf3onif
import { isAbsolute, relative } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryBuildOptions,
	FactoryBuiltStepResult,
	FactoryWaveBase,
	FactoryStepBuildOutcome
} from './factoryBuild.types';
import type { FactoryPlannedPart } from './factoryPlan.types';
import { buildSingleStep } from './factoryBuildStep';
import {
	createFakePrRunner,
	createShellPrRunner,
	openFactoryPr
} from '../../../services/development-tooling/factory-pr-service/openFactoryPr';
/** Keep only the first `limit` parts in wave order, dropping waves left empty. */
export function limitWaves(waves: FactoryPlannedPart[][], limit?: number) {
	if (limit === undefined) return waves;
	let left = limit;
	const kept = waves.map((wave) => {
		const slice = wave.slice(0, Math.max(0, left));
		left -= slice.length;
		return slice;
	});
	return kept.filter((wave) => wave.length > 0);
}

/** Build wave by wave, chaining passing upstream outputs into downstream waves; a twice-failed part stops the build. */
export async function runWaves(
	waves: FactoryPlannedPart[][],
	base: FactoryWaveBase,
	outsideByStep: Map<string, string[] | undefined>
) {
	const outcomes: FactoryStepBuildOutcome[] = [];
	const upstreamOutputs: Record<string, unknown> = {};
	for (let w = 0; w < waves.length; w += 1) {
		const waveUpstream = { ...upstreamOutputs };
		const wave = await Promise.all(
			waves[w].map((part) =>
				buildSingleStep({
					...base,
					part,
					wave: w,
					upstreamOutputs: waveUpstream,
					outsideActions: outsideByStep.get(part.stepId)
				})
			)
		);
		outcomes.push(...wave);
		if (wave.some((outcome) => outcome.step.status === 'failed')) break;
		for (const outcome of wave) {
			if (outcome.sampleOutputs) Object.assign(upstreamOutputs, outcome.sampleOutputs);
		}
	}
	return {
		steps: outcomes.map((outcome) => outcome.step),
		modelCalls: outcomes.flatMap((outcome) => outcome.modelCalls)
	};
}

/** Part 6: the factory's code and test rows only, on factory/<Name>. */
export function openBuildPr(
	name: string,
	root: string,
	steps: FactoryBuiltStepResult[],
	options: FactoryBuildOptions & { mock: boolean }
) {
	const files = steps
		.flatMap((step) => [step.modulePath, step.judgeRowsPath, step.samplesPath])
		.map((file) => relative(root, file));
	if (files.some((file) => file.startsWith('..') || isAbsolute(file))) {
		throw new ExpectedCliError(`out-outside-repo: --out must be inside ${root} to open the PR.`);
	}
	const body = [
		`Factory ${name} built from its approved plan.`,
		...steps.map(
			(step) => `- ${step.stepId}: ${step.verdicts.length} rows passed, ${step.attempts} attempt(s)`
		)
	].join('\n');
	const runner =
		options.prRunner ?? (options.mock ? createFakePrRunner('') : createShellPrRunner());
	const title = `feat: build factory ${name}`;
	return openFactoryPr({
		root,
		files,
		branch: `factory/${name}`,
		title,
		body,
		runner,
		mock: options.mock
	});
}

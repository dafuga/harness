// @harness-uid u_kw7hf3onif
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FactoryStepImplementation } from '../../../../packages/factory-runtime/src';
import { factoryAiModelLadder } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryBuildOptions, FactoryBuildReceipt } from './factoryBuild.types';
import { computeDependencyWaves, computeJudgeHash } from './factoryBuildJudge';
import { requireExpectedValues } from './factoryBuildRowCases';
import {
	readBuiltFactoriesCount,
	recordBuiltFactory,
	summarizeBuildRun,
	writeBuildReceipt
} from './factoryBuildStatus';
import { limitWaves, runWaves, openBuildPr } from './factoryBuildWaves';
import { runCommandLine } from './commandFactoryLine';
import type { Design, FactoryPlanReceipt } from './factoryPlan.types';
import { readApprovedFactoryDesign, readApprovedFactoryPlan } from './factoryPlanApproval';
import { renderFactoryBuildSheet } from './factoryBuildSheet';
import { findMissingAdapters } from './factoryRunAdapterRegistry';
import { recordFactoryRun } from './recordFactoryRun';
import { checkFactoryReferences } from './factoryReferenceScope';
import {
	buildDeps,
	buildStatus,
	createBuildLiveCaller,
	parseBuildConfig
} from './factoryBuildRunnerConfig';

export const FACTORY_BUILD_MODEL_LADDER = factoryAiModelLadder;
export const FACTORY_BUILD_MODEL = factoryAiModelLadder[0].model;
export const FACTORY_BUILD_EFFORT = factoryAiModelLadder[0].effort;

export { createBuildLiveCaller };

export { compileStepCode, createMockBuildCaller, mockStepCode } from './factoryBuildCode';
export { createFakeIssueOpener } from './factoryBuildIssue';
export { buildFactoryTaskPrompt, judgeAiStepReplay } from './factoryBuildJudge';
export { judgeFactoryStep } from './factoryBuildRows';
export { readBuiltFactoriesCount } from './factoryBuildStatus';

export async function runFactoryBuild(
	name: string,
	options: FactoryBuildOptions = {}
): Promise<FactoryBuildReceipt> {
	const config = parseBuildConfig(options);
	const { root, budgetUsd } = config;
	const factory = 'FactoryBuildFactory';
	const outDir = resolve(root, options.outDir ?? join('output', 'built-factories', name));
	const state = await runCommandLine(
		{ name: factory, budgetUsd, onReceipt: options.onReceipt },
		{ name, root },
		{
			'check-factory-references-start': async () => {
				const result = await checkFactoryReferences(root, name, 'build-start');
				return { output: { factoryCheckStart: result } };
			},
			'check-approvals': () => ({
				output: {
					plan: readApprovedFactoryPlan(name, root),
					design: readApprovedFactoryDesign(root, name).spec
				}
			}),
			'prepare-waves': ({ inputs }) => {
				const plan = inputs.plan as FactoryPlanReceipt;
				const design = inputs.design as Design;
				const gap = findMissingAdapters(
					design.context.app,
					new Map(design.steps.map((s) => [s.id, s.outsideActions]))
				);
				if (gap)
					throw new ExpectedCliError(
						'missing adapter ' + gap.missing.join(', ') + ' on step "' + gap.stepId + '"'
					);
				// An injected caller is a test seam: the CLI never passes one, so real builds always check.
				if (!config.mock && !options.modelCaller) requireExpectedValues(outDir, plan.parts);
				return { output: { waves: computeDependencyWaves(plan.parts) } };
			},
			'build-and-judge': buildStep(name, outDir, config, options),
			'check-factory-references-before-land': async () => {
				const result = await checkFactoryReferences(root, name, 'build-end');
				return { output: { factoryCheckBeforeLand: result } };
			},
			'record-and-review': reviewStep(name, outDir, config, options)
		},
		{
			'check-factory-references-start': ['factory-reference-check:invoke'],
			'build-and-judge': ['model-call:coder', 'tracker:issue'],
			'check-factory-references-before-land': ['factory-reference-check:invoke'],
			'record-and-review': ['git:open-pr']
		}
	);
	return state.receipt as FactoryBuildReceipt;
}

function buildStep(
	name: string,
	outDir: string,
	config: ReturnType<typeof parseBuildConfig>,
	options: FactoryBuildOptions
): FactoryStepImplementation {
	const { root, mock, budgetUsd, parts, modelLadder } = config;
	return async ({ inputs }) => {
		const plan = inputs.plan as FactoryPlanReceipt;
		const design = inputs.design as Design;
		const waves = inputs.waves as ReturnType<typeof computeDependencyWaves>;
		mkdirSync(outDir, { recursive: true });
		const base = {
			root,
			outDir,
			factoryName: name,
			budgetUsd,
			paid: !mock && !modelLadder[0].model.startsWith('gpt-6'),
			resume: options.resume === true,
			modelLadder,
			...buildDeps(plan, { root, mock }, options)
		};
		const built = await runWaves(
			limitWaves(waves, parts),
			base,
			new Map(design.steps.map((s) => [s.id, s.outsideActions]))
		);
		return {
			output: { built },
			costUsd: built.modelCalls.reduce((sum, c) => sum + c.costUsd, 0)
		};
	};
}

function reviewStep(
	name: string,
	outDir: string,
	config: ReturnType<typeof parseBuildConfig>,
	options: FactoryBuildOptions
): FactoryStepImplementation {
	const { root, mock, parts, modelLadder } = config;
	return async ({ inputs }) => {
		const plan = inputs.plan as FactoryPlanReceipt;
		const spec = inputs.design as Design;
		const { steps, modelCalls } = inputs.built as Awaited<ReturnType<typeof runWaves>>;
		const status = buildStatus(steps, plan.parts.length, parts);
		const run = await recordFactoryRun({ root, spec, mode: mock ? 'mock' : 'live', steps });
		const pr =
			status === 'complete' && parts === undefined
				? await openBuildPr(name, root, steps, { ...options, mock })
				: undefined;
		const sheetRun = summarizeBuildRun(mock, status, steps, modelCalls);
		const sheet = await renderFactoryBuildSheet({
			root,
			outDir,
			factoryName: name,
			parts: plan.parts,
			run: sheetRun,
			png: options.sheetPng === true
		});
		const factoriesBuilt =
			status === 'complete' ? recordBuiltFactory(root, name) : readBuiltFactoriesCount(root);
		const waves = inputs.waves as ReturnType<typeof computeDependencyWaves>;
		const receipt = writeBuildReceipt(outDir, {
			...sheetRun,
			factory: 'FactoryBuildFactory',
			name,
			model: modelLadder[0].model,
			effort: modelLadder[0].effort,
			modelCalls,
			judgeHash: computeJudgeHash(plan.parts),
			waves: waves.map((w) => w.map((p) => p.stepId)),
			sheet,
			factoriesBuilt,
			run,
			...(pr ? { pr } : {})
		});
		return { output: { receipt } };
	};
}

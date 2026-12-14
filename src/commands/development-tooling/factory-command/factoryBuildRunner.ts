// @harness-uid u_kw7hf3onif
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type {
	FactoryStepImplementation,
	MuseMetaAdapter
} from '../../../../packages/factory-runtime/src';
import { factoryAiModelLadder } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type {
	FactoryBuildModelCaller,
	FactoryBuildOptions,
	FactoryBuildReceipt,
	FactoryBuiltStepResult
} from './factoryBuild.types';
import { createMockBuildCaller } from './factoryBuildCode';
import { createFakeIssueOpener, createTrackerIssueOpener } from './factoryBuildIssue';
import { computeDependencyWaves, computeJudgeHash } from './factoryBuildJudge';
import {
	readBuiltFactoriesCount,
	recordBuiltFactory,
	summarizeBuildRun,
	writeBuildReceipt
} from './factoryBuildStatus';
import { limitWaves, runWaves, openBuildPr } from './factoryBuildWaves';
import { runCommandLine } from './commandFactoryLine';
import type { Design, FactoryPlanReceipt } from './factoryPlan.types';
import { validatePlanActionReplies } from './factoryPlanActionReplies';
import { readApprovedFactoryDesign, readApprovedFactoryPlan } from './factoryPlanApproval';
import { resolvePlanModelLadder } from './factoryPlanContracts';
import { renderFactoryBuildSheet } from './factoryBuildSheet';
import { liveModelCaller } from './factoryRunModel';
import { findMissingAdapters } from './factoryRunAdapterRegistry';
import { recordFactoryRun } from './recordFactoryRun';

export const FACTORY_BUILD_MODEL_LADDER = factoryAiModelLadder;
export const FACTORY_BUILD_MODEL = factoryAiModelLadder[0].model;
export const FACTORY_BUILD_EFFORT = factoryAiModelLadder[0].effort;

export { compileStepCode, createMockBuildCaller, mockStepCode } from './factoryBuildCode';
export { createFakeIssueOpener } from './factoryBuildIssue';
export { buildFactoryTaskPrompt, judgeAiStepReplay } from './factoryBuildJudge';
export { judgeFactoryStep } from './factoryBuildRows';
export { readBuiltFactoriesCount } from './factoryBuildStatus';

/** Live caller for build-factory AI calls: use the shared factory model transport. */
export function createBuildLiveCaller(
	cwd: string,
	museAdapter?: MuseMetaAdapter
): FactoryBuildModelCaller {
	const callLive = liveModelCaller(cwd, museAdapter);
	return (request) => callLive({ ...request, stepId: request.unitId });
}

function parsePartsLimit(parts?: number) {
	if (parts !== undefined && (!Number.isInteger(parts) || parts < 1)) {
		throw new ExpectedCliError('--parts must be a whole number of at least 1.');
	}
	return parts;
}

/** complete: unlimited run, every planned part passed; partial: --parts run with no failure. */
function buildStatus(steps: FactoryBuiltStepResult[], planned: number, parts?: number) {
	if (!steps.every((s) => s.status === 'passed')) return 'failed' as const;
	if (steps.length === planned && parts === undefined) return 'complete' as const;
	return parts === undefined ? ('failed' as const) : ('partial' as const);
}

function parseBuildConfig(options: FactoryBuildOptions) {
	const root = resolve(options.root ?? process.cwd());
	const env = options.env ?? process.env;
	const mock = options.mock === true || env.HARNESS_BUILD_MOCK === '1';
	const budgetUsd = options.budgetUsd ?? 5;
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
		throw new ExpectedCliError('Factory build budget must be positive.');
	}
	const parts = parsePartsLimit(options.parts);
	const modelLadder = resolvePlanModelLadder({
		modelLadder: options.modelLadder,
		model: options.model,
		maxModel: options.maxModel,
		env
	});
	if (mock) assertOfflineEnvironment(env);
	return { root, mock, budgetUsd, parts, modelLadder };
}

function buildDeps(
	plan: FactoryPlanReceipt,
	config: { root: string; mock: boolean },
	options: FactoryBuildOptions
) {
	return config.mock
		? {
				caller: createMockBuildCaller(plan.parts),
				issueOpener: options.issueOpener ?? createFakeIssueOpener()
			}
		: {
				caller: options.modelCaller ?? createBuildLiveCaller(config.root),
				issueOpener: options.issueOpener ?? createTrackerIssueOpener()
			};
}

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
			'check-approvals': () => ({
				output: {
					plan: readApprovedFactoryPlan(name, root),
					design: readApprovedFactoryDesign(root, name).spec
				}
			}),
			'prepare-waves': ({ inputs }) => {
				const plan = inputs.plan as FactoryPlanReceipt;
				const design = inputs.design as Design;
				const outsideByStep = new Map(design.steps.map((s) => [s.id, s.outsideActions]));
				const gap = findMissingAdapters(design.context.app, outsideByStep);
				if (gap)
					throw new ExpectedCliError(
						'missing adapter ' + gap.missing.join(', ') + ' on step "' + gap.stepId + '"'
					);
				validatePlanActionReplies(plan.parts, outsideByStep);
				return { output: { waves: computeDependencyWaves(plan.parts) } };
			},
			'build-and-judge': buildStep(name, outDir, config, options),
			'record-and-review': reviewStep(name, outDir, config, options)
		},
		{
			'build-and-judge': ['model-call:coder', 'tracker:issue'],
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
			status === 'complete' && options.publish !== false
				? await openBuildPr(name, root, steps, { ...options, mock })
				: undefined;
		const sheetRun = summarizeBuildRun(mock, status, steps, modelCalls);
		const sheet = await renderFactoryBuildSheet({
			root,
			outDir,
			factoryName: name,
			parts: plan.parts,
			run: { ...sheetRun, modelCalls },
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

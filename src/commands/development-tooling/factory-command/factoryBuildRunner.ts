// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { MuseMetaAdapter } from '../../../../packages/factory-runtime/src';
import { factoryAiModelLadder } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type {
	FactoryBuildModelCaller,
	FactoryBuildOptions,
	FactoryBuildReceipt,
	FactoryBuiltStepResult,
	FactoryWaveBase,
	FactoryStepBuildOutcome
} from './factoryBuild.types';
import { createMockBuildCaller } from './factoryBuildCode';
import { createFakeIssueOpener, createTrackerIssueOpener } from './factoryBuildIssue';
import { computeDependencyWaves, computeJudgeHash } from './factoryBuildJudge';
import { readBuiltFactoriesCount, recordBuiltFactory } from './factoryBuildStatus';
import { buildSingleStep } from './factoryBuildStep';
import type { FactoryPlanReceipt, FactoryPlannedPart } from './factoryPlan.types';
import { readApprovedFactoryDesign, readApprovedFactoryPlan } from './factoryPlanApproval';
import { resolvePlanModelLadder } from './factoryPlanContracts';
import { renderFactoryBuildSheet } from './factoryBuildSheet';
import {
	createFakePrRunner,
	createShellPrRunner,
	openFactoryPr
} from '../../../services/development-tooling/factory-pr-service/openFactoryPr';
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

/** Live caller for build-factory AI calls: routes `muse-*` to MuseMetaAdapter and `claude-*` to structuredDesignCall. */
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

/** complete: every planned part passed; partial: --parts stopped early with no failure. */
function buildStatus(steps: FactoryBuiltStepResult[], planned: number, parts?: number) {
	if (!steps.every((s) => s.status === 'passed')) return 'failed' as const;
	if (steps.length === planned) return 'complete' as const;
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

/** Keep only the first `limit` parts in wave order, dropping waves left empty. */
function limitWaves(waves: FactoryPlannedPart[][], limit?: number) {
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
async function runWaves(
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
function openBuildPr(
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

function buildDeps(
	plan: FactoryPlanReceipt,
	config: { root: string; mock: boolean },
	options: FactoryBuildOptions
) {
	if (config.mock) {
		return {
			caller: createMockBuildCaller(plan.parts),
			issueOpener: options.issueOpener ?? createFakeIssueOpener()
		};
	}
	return {
		caller: options.modelCaller ?? createBuildLiveCaller(config.root),
		issueOpener: options.issueOpener ?? createTrackerIssueOpener()
	};
}

function writeReceipt(outDir: string, receipt: Omit<FactoryBuildReceipt, 'receiptPath'>) {
	const receiptPath = join(outDir, 'receipt.json');
	const full: FactoryBuildReceipt = { ...receipt, receiptPath };
	writeFileSync(receiptPath, `${JSON.stringify(full, null, '\t')}\n`);
	return full;
}

/** Run `harness build factory <Name>` from the approved plan, bottom-up in dependency waves. */
export async function runFactoryBuild(
	name: string,
	options: FactoryBuildOptions = {}
): Promise<FactoryBuildReceipt> {
	const { root, mock, budgetUsd, parts, modelLadder } = parseBuildConfig(options);
	const plan = readApprovedFactoryPlan(name, root);
	const { spec } = readApprovedFactoryDesign(root, name);
	const waves = computeDependencyWaves(plan.parts);
	const outDir = resolve(root, options.outDir ?? join('output', 'built-factories', name));
	mkdirSync(outDir, { recursive: true });
	const deps = buildDeps(plan, { root, mock }, options);
	const base = {
		root,
		outDir,
		factoryName: name,
		budgetUsd,
		paid: !mock,
		resume: options.resume === true,
		modelLadder,
		...deps
	};
	const outsideByStep = new Map(spec.steps.map((s) => [s.id, s.outsideActions]));
	const gap = findMissingAdapters(spec.context.app, outsideByStep);
	if (gap)
		throw new ExpectedCliError(`missing adapter ${gap.missing.join(', ')} on step "${gap.stepId}"`);
	const { steps, modelCalls } = await runWaves(limitWaves(waves, parts), base, outsideByStep);
	const status = buildStatus(steps, plan.parts.length, parts);
	const allPassed = status === 'complete';
	const run = await recordFactoryRun({ root, spec, mode: mock ? 'mock' : 'live', steps });
	const pr = allPassed ? await openBuildPr(name, root, steps, { ...options, mock }) : undefined;
	const sheetRun = {
		mode: mock ? ('MOCK' as const) : ('LIVE' as const),
		status,
		costUsd: modelCalls.reduce((sum, call) => sum + call.costUsd, 0),
		paidCalls: modelCalls.filter((call) => call.paid).length,
		steps
	};
	const sheet = await renderFactoryBuildSheet({
		root,
		outDir,
		factoryName: name,
		parts: plan.parts,
		run: sheetRun,
		png: options.sheetPng === true
	});
	return writeReceipt(outDir, {
		...sheetRun,
		name,
		model: modelLadder[0].model,
		effort: modelLadder[0].effort,
		modelCalls,
		judgeHash: computeJudgeHash(plan.parts),
		waves: waves.map((wave) => wave.map((part) => part.stepId)),
		sheet,
		factoriesBuilt: allPassed ? recordBuiltFactory(root, name) : readBuiltFactoriesCount(root),
		run,
		...(pr ? { pr } : {})
	});
}

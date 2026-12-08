// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type {
	FactoryBuildModelCaller,
	FactoryBuildOptions,
	FactoryBuildReceipt,
	FactoryBuiltStepResult
} from './factoryBuild.types';
import {
	computeDependencyWaves,
	computeJudgeHash,
	judgeFactoryStep as judgeFactoryStepFromExpected
} from './factoryBuildJudge';
import { readBuiltFactoriesCount, recordBuiltFactory } from './factoryBuildStatus';
import { buildSingleStep } from './factoryBuildStep';
import type { FactoryPlanReceipt } from './factoryPlan.types';
import { runFactoryPlan } from './factoryPlanRunner';

export const FACTORY_BUILD_MODEL = 'claude-haiku-5-5' as const;
export const FACTORY_BUILD_EFFORT = 'max' as const;

export { buildFactoryTaskPrompt, judgeAiStepReplay } from './factoryBuildJudge';
export { readBuiltFactoriesCount } from './factoryBuildStatus';

function defaultLiveCaller(cwd: string): FactoryBuildModelCaller {
	return async (request) => {
		const res = await structuredDesignCall(cwd, {
			model: FACTORY_BUILD_MODEL,
			effort: FACTORY_BUILD_EFFORT,
			prompt: request.prompt,
			schema: request.schema,
			budget: request.maxBudgetUsd,
			signal: AbortSignal.timeout(120_000)
		});
		return { model: res.model, costUsd: res.costUsd, data: res.data };
	};
}

function parseBuildConfig(name: string, options: FactoryBuildOptions) {
	const root = resolve(options.root ?? process.cwd());
	const env = options.env ?? process.env;
	const mock = options.mock === true || env.HARNESS_BUILD_MOCK === '1';
	const budgetUsd = options.budgetUsd ?? 5;
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
		throw new ExpectedCliError('Factory build budget must be positive.');
	}
	if (mock) assertOfflineEnvironment(env);
	const designPath = join(root, 'designs', 'factories', name, 'factory.json');
	if (!existsSync(designPath)) {
		throw new ExpectedCliError(`Missing factory design: designs/factories/${name}/factory.json`);
	}
	return { root, mock, budgetUsd, specJson: readFileSync(designPath, 'utf8') };
}

async function resolvePlan(
	name: string,
	root: string,
	mock: boolean,
	options: FactoryBuildOptions
): Promise<FactoryPlanReceipt> {
	if (options.plan) return options.plan;
	const savedPlan = join(root, 'output', 'build-plans', 'factories', name, 'plan.json');
	if (existsSync(savedPlan)) {
		return JSON.parse(readFileSync(savedPlan, 'utf8')) as FactoryPlanReceipt;
	}
	return runFactoryPlan(name, { root, mock, env: options.env, skipPngRender: true });
}

async function runWaves(
	waves: FactoryPlanReceipt['parts'][],
	base: {
		root: string;
		outDir: string;
		factoryName: string;
		mock: boolean;
		budgetUsd: number;
		specJson: string;
		injectFailure?: FactoryBuildOptions['injectFailure'];
		caller?: FactoryBuildModelCaller;
	}
) {
	const steps: FactoryBuiltStepResult[] = [];
	let costUsd = 0;
	let paidCalls = 0;
	for (let w = 0; w < waves.length; w += 1) {
		const waveResults = await Promise.all(
			waves[w].map((part) => buildSingleStep({ ...base, part, wave: w }))
		);
		for (const item of waveResults) {
			steps.push(item.step);
			costUsd += item.costUsd;
			paidCalls += item.paidCalls;
		}
	}
	return { steps, costUsd, paidCalls };
}

/** Run `harness build factory <Name>` bottom-up in dependency waves with contract-tester judging. */
export async function runFactoryBuild(
	name: string,
	options: FactoryBuildOptions = {}
): Promise<FactoryBuildReceipt> {
	const { root, mock, budgetUsd, specJson } = parseBuildConfig(name, options);
	const plan = await resolvePlan(name, root, mock, options);
	const judgeHash = computeJudgeHash(plan.parts);
	const waves = computeDependencyWaves(plan.parts);
	const outDir = resolve(root, options.outDir ?? join('output', 'built-factories', name));
	mkdirSync(outDir, { recursive: true });
	const caller = mock ? undefined : (options.modelCaller ?? defaultLiveCaller(root));
	const { steps, costUsd, paidCalls } = await runWaves(waves, {
		root,
		outDir,
		factoryName: name,
		mock,
		budgetUsd,
		specJson,
		injectFailure: options.injectFailure,
		caller
	});
	const allPassed = steps.every((s) => s.status === 'passed');
	const factoriesBuilt = allPassed ? recordBuiltFactory(root, name) : readBuiltFactoriesCount(root);
	const receiptPath = join(outDir, 'receipt.json');
	const receipt: FactoryBuildReceipt = {
		mode: mock ? 'MOCK' : 'LIVE',
		name,
		model: FACTORY_BUILD_MODEL,
		effort: FACTORY_BUILD_EFFORT,
		status: allPassed ? 'complete' : 'failed',
		costUsd: mock ? 0 : costUsd,
		paidCalls: mock ? 0 : paidCalls,
		judgeHash,
		waves: waves.map((wave) => wave.map((part) => part.stepId)),
		steps,
		receiptPath,
		factoriesBuilt
	};
	writeFileSync(receiptPath, `${JSON.stringify(receipt, null, '\t')}\n`);
	return receipt;
}

/* Red-phase stubs: right signatures, old behaviour; replaced by the fix commit. */
export function compileStepCode(code: string): { ok: true; js: string } {
	return { ok: true, js: code };
}

export function mockStepCode(_part: FactoryPlanReceipt['parts'][number]): string {
	return '';
}

export async function judgeFactoryStep(
	part: FactoryPlanReceipt['parts'][number],
	_code: string,
	_options: { wording?: string } = {}
) {
	return judgeFactoryStepFromExpected(part);
}

export function createMockBuildCaller(
	_parts: FactoryPlanReceipt['parts']
): FactoryBuildModelCaller {
	return async (request) => ({ model: request.model, costUsd: 0, data: { code: '' } });
}

export function createFakeIssueOpener() {
	return {
		kind: 'fake' as const,
		opened: [] as Array<{ id: string; title: string; text: string }>,
		async open(title: string, text: string) {
			return { id: 'none', title, text };
		}
	};
}

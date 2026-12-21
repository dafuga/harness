import { resolve } from 'node:path';
import type { MuseMetaAdapter } from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type {
	FactoryBuildModelCaller,
	FactoryBuildOptions,
	FactoryBuiltStepResult
} from './factoryBuild.types';
import { createMockBuildCaller } from './factoryBuildCode';
import { createFakeIssueOpener, createTrackerIssueOpener } from './factoryBuildIssue';
import type { FactoryPlanReceipt } from './factoryPlan.types';
import { resolvePlanModelLadder } from './factoryPlanContracts';
import { liveModelCaller } from './factoryRunModel';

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

/** complete: every planned part passed; partial: --parts stopped early with no failure. */
export function buildStatus(steps: FactoryBuiltStepResult[], planned: number, parts?: number) {
	if (!steps.every((s) => s.status === 'passed')) return 'failed' as const;
	if (steps.length === planned) return 'complete' as const;
	return parts === undefined ? ('failed' as const) : ('partial' as const);
}

export function parseBuildConfig(options: FactoryBuildOptions) {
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

export function buildDeps(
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

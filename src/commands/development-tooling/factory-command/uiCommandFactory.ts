// @harness-uid u_kw7hf3onif
import { resolveOptionalBuildBudgets, resolveOptionalHistoryPath } from './buildBenchmark';
import { loadSharedShell } from '../build-command/designSharedShell';
import { factoryCommandModel } from './registerFactoryRun';
import { join, resolve } from 'node:path';
import { builtinFactoryRoot } from './factoryRunLoad';
import { randomUUID } from 'node:crypto';
import { ExpectedCliError } from '../../../core/errors';
import type { BuildKind, BuildOptions } from '../build-command/buildStages.types';
import { recordBuild } from './uiBuildReceipt';
import { finalizeBuildLanding } from './factoryRunUiBuildLand';
import { runFactory } from './factoryRunRunner';
import { runInputs, readJsonFile } from './registerFactoryRun';
import type { FactoryRunOptions } from './factoryRun.types';
import { uiHost } from './uiCommandFactoryHost';
import { checkUiFactoryReferences } from './factoryReferenceCli';

const factories = { design: 'UIDesignFactory', plan: 'UIPlanFactory', build: 'UIBuildFactory' };
const root = builtinFactoryRoot();

function skipPublish(options: BuildOptions, supplied: Record<string, unknown>) {
	return (
		options.publish === false ||
		supplied.publish === false ||
		supplied.publish === 'false' ||
		supplied['no-publish'] === true ||
		supplied['--no-publish'] === true
	);
}

function request(
	kind: BuildKind,
	name: string,
	options: BuildOptions,
	context: { mock: boolean; budget: number }
) {
	const { mock, budget } = context;
	const supplied = runInputs(options);
	const item =
		options.item ??
		supplied.item ??
		(options.from?.match(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/) ? options.from : undefined);
	const common = {
		...supplied,
		'no-publish': skipPublish(options, supplied),
		kind,
		name,
		...(options.video ? { video: true } : {}),
		...(options.designTier ? { designTier: options.designTier } : {}),
		...(item ? { item, trackerItem: item } : {}),
		budget
	};
	return { ...common, ...modeInputs(options, { name, kind, budget, item, mock }, supplied) };
}
function modeInputs(
	options: BuildOptions,
	info: { name: string; kind: BuildKind; budget: number; item: unknown; mock: boolean },
	supplied: Record<string, unknown>
) {
	const { name, kind, budget, item, mock } = info;
	if (options.design)
		return {
			...(options.hubBuild !== undefined ? { 'hub-build': options.hubBuild } : {}),
			'page-name': name,
			'canvas-name': options.canvas ?? supplied['canvas-name'] ?? name,
			'budget-usd': budget,
			'tracker-item': item
		};
	if (options.plan)
		return {
			'target name': name,
			'budget USD': budget,
			'--mock': mock,
			...(options.manifest ? { manifestPath: options.manifest } : {}),
			...(options.sharedOnly ? { '--shared-only': true } : {})
		};
	return buildInputs(options, supplied, name, kind);
}
function designMatchFlags(options: BuildOptions) {
	return {
		...(options.designMatchTarget !== undefined
			? { designMatchTarget: Number(options.designMatchTarget) }
			: {}),
		...(options.designMatchMaxRounds !== undefined
			? { designMatchMaxRounds: Number(options.designMatchMaxRounds) }
			: {})
	};
}

function buildInputs(
	options: BuildOptions,
	supplied: Record<string, unknown>,
	name: string,
	kind: BuildKind
) {
	return {
		from: supplied.from ?? supplied.planCommit ?? 'HEAD',
		parts: options.parts ?? supplied.parts ?? [name],
		mode: options.mode ?? supplied.mode ?? 'create',
		target: options.target ?? supplied.target ?? kind,
		concurrency: supplied.concurrency ?? 1,
		...designMatchFlags(options),
		...resolveOptionalBuildBudgets(options.budget, supplied),
		...resolveOptionalHistoryPath(options.benchmarkHistory, supplied)
	};
}

function attachBuildLanding(
	name: string,
	inputs: Record<string, unknown>,
	mock: boolean,
	receipt: Awaited<ReturnType<typeof runFactory>>
) {
	const landing = finalizeBuildLanding({
		root: process.cwd(),
		name,
		item: typeof inputs.item === 'string' ? inputs.item : undefined,
		mock,
		noPublish: inputs['no-publish'] === true,
		receipt
	});
	receipt.landing = landing;
	if (landing.needsReview) process.exitCode = 1;
}

function finishUiBuild(
	name: string,
	inputs: Record<string, unknown>,
	mock: boolean,
	receipt: Awaited<ReturnType<typeof runFactory>>
) {
	attachBuildLanding(name, inputs, mock, receipt);
	return recordBuild(String(inputs.item ?? randomUUID()), mock, receipt);
}

async function runPreChecks(
	mode: 'design' | 'plan' | 'build',
	name: string,
	options: BuildOptions,
	inputs: Record<string, unknown>
) {
	checkHubDesign(mode, options, inputs);
	if (mode === 'plan') await checkUiFactoryReferences('plan', name, options, inputs);
	if (mode === 'build') await checkUiFactoryReferences('build-start', name, options, inputs);
}

export async function runUiCommand(kind: BuildKind, name: string, options: BuildOptions) {
	const mock = offline(options);
	const budgetUsd = Number(options.budgetUsd ?? 5);
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0)
		throw new ExpectedCliError('Budget must be a positive finite number.');
	const mode = uiMode(options);
	const factory = factories[mode];
	const inputs: Record<string, unknown> = request(kind, name, options, { mock, budget: budgetUsd });
	await runPreChecks(mode, name, options, inputs);
	const flow = options.flow ?? selectFlow(options, mock);
	const outDir = resolve(options.out ?? join('output', 'factory-runs', factory, randomUUID()));
	const receipt = await runFactory(factory, {
		uiProjectRoot: process.cwd(),
		deferInitialReceipt: inputs.mode === 'create',
		root,
		outDir,
		flow,
		inputs,
		mock,
		budgetUsd,
		model: factoryCommandModel(options),
		maxModel: options.maxModel,
		fixture: readJsonFile(options.fixture) as FactoryRunOptions['fixture'],
		outsideAdapter: mock ? undefined : uiHost(outDir, mode, inputs)
	});
	if (receipt.status === 'failed') process.exitCode = 1;
	if (mode === 'build') await checkUiFactoryReferences('build-end', name, options, inputs);
	return mode === 'build' ? finishUiBuild(name, inputs, mock, receipt) : receipt;
}

function checkHubDesign(mode: string, options: BuildOptions, inputs: Record<string, unknown>) {
	if (options.hubBuild !== undefined && mode !== 'design')
		throw new ExpectedCliError('--hub-build requires design mode.');
	if (mode === 'design') loadSharedShell(process.cwd(), inputs);
}

function selectFlow(options: BuildOptions, mock: boolean) {
	if (options.design) return 'main-design-and-publish';
	if (!options.plan) return 'build-approved-ui-page';
	if (options.sharedOnly) return 'plan-ui-shared-only';
	return mock ? 'plan-ui-mock' : 'plan-ui';
}

function offline(options: BuildOptions) {
	return options.mock === true || process.env.HARNESS_BUILD_MOCK === '1';
}
function uiMode(options: BuildOptions) {
	if (options.design) return 'design';
	return options.plan ? 'plan' : 'build';
}

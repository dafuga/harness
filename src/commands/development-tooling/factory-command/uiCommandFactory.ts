// @harness-uid u_kw7hf3onif
import { factoryCommandModel } from './registerFactoryRun';
import { join, resolve } from 'node:path';
import { builtinFactoryRoot } from './factoryRunLoad';
import { randomUUID } from 'node:crypto';
import { ExpectedCliError } from '../../../core/errors';
import type { BuildKind, BuildOptions } from '../build-command/buildStages.types';
import { recordBuild } from './uiBuildReceipt';
import { runFactory } from './factoryRunRunner';
import { runInputs, readJsonFile } from './registerFactoryRun';
import type { FactoryRunOptions } from './factoryRun.types';
import { hostOutsideAdapter } from './factoryRunAdapters';

const factories = { design: 'UIDesignFactory', plan: 'UIPlanFactory', build: 'UIBuildFactory' };
const root = builtinFactoryRoot();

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
			'page-name': name,
			'canvas-name': options.canvas ?? supplied['canvas-name'] ?? name,
			'budget-usd': budget,
			'tracker-item': item,
			'no-publish': options.publish === false || supplied['no-publish'] === true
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
function buildInputs(
	options: BuildOptions,
	supplied: Record<string, unknown>,
	name: string,
	kind: BuildKind
) {
	return {
		from: supplied.from ?? 'HEAD',
		parts: options.parts ?? supplied.parts ?? [name],
		mode: options.mode ?? supplied.mode ?? 'create',
		target: options.target ?? supplied.target ?? kind,
		concurrency: supplied.concurrency ?? 1
	};
}

export async function runUiCommand(kind: BuildKind, name: string, options: BuildOptions) {
	const mock = offline(options);
	const budgetUsd = Number(options.budgetUsd ?? 5);
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0)
		throw new ExpectedCliError('Budget must be a positive finite number.');
	const mode = uiMode(options);
	const factory = factories[mode];
	const inputs = request(kind, name, options, { mock, budget: budgetUsd });
	const flow = options.flow ?? selectFlow(options, mock);
	const outDir = resolve(options.out ?? join('output', 'factory-runs', factory, randomUUID()));
	const receipt = await runFactory(factory, {
		uiProjectRoot: process.cwd(),
		root,
		outDir,
		flow,
		inputs,
		mock,
		budgetUsd,
		model: uiModel(mode, options),
		maxModel: options.maxModel,
		fixture: readJsonFile(options.fixture) as FactoryRunOptions['fixture'],
		outsideAdapter: mock ? undefined : hostOutsideAdapter(process.cwd(), outDir)
	});
	if (receipt.status === 'failed') process.exitCode = 1;
	return mode === 'build'
		? recordBuild(String(inputs.item ?? randomUUID()), mock, receipt)
		: receipt;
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

function uiModel(mode: keyof typeof factories, options: BuildOptions) {
	if (mode === 'plan' && options.model === 'gemini-4-hydrogen:medium') return options.model;
	return factoryCommandModel(options);
}

// @harness-uid u_kw7hf3onif
import { resolveOptionalBuildBudgets, resolveOptionalHistoryPath } from './buildBenchmark';
import { loadSharedShell } from '../build-command/designSharedShell';
import { factoryCommandModel } from './registerFactoryRun';
import { join, resolve } from 'node:path';
import { builtinFactoryRoot } from './factoryRunLoad';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { ExpectedCliError } from '../../../core/errors';
import type { BuildKind, BuildOptions } from '../build-command/buildStages.types';
import { recordBuild } from './uiBuildReceipt';
import { runFactory } from './factoryRunRunner';
import { runInputs, readJsonFile } from './registerFactoryRun';
import { FAMILY_ALIASES } from './factoryRunAdapterRegistry';
import type { FactoryOutsideAdapter, FactoryRunOptions } from './factoryRun.types';
import { hostOutsideAdapter } from './factoryRunAdapters';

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
		...resolveOptionalBuildBudgets(options.budget, supplied),
		...resolveOptionalHistoryPath(options.benchmarkHistory, supplied)
	};
}

// `show-ref --exists` requires Git 2.43+. `for-each-ref` exits 0 with empty output when absent,
// 0 with the ref name when present, and nonzero when the repository cannot be read.
function missingRef(cwd: string, ref: string) {
	const result = spawnSync('git', ['--git-dir=.git', 'for-each-ref', '--format=%(refname)', ref], {
		cwd,
		env: { ...process.env, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' },
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore'],
		timeout: 5000
	});
	return result.status === 0 && result.stdout.trim() === '';
}

function freshStart(
	cwd: string,
	inputs: Record<string, unknown>,
	request: Record<string, unknown>
) {
	const { item, branch } = request;
	return (
		typeof item === 'string' &&
		/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item) &&
		item === inputs.item &&
		typeof branch === 'string' &&
		branch === inputs.from &&
		!branch.startsWith('build/') &&
		missingRef(cwd, 'refs/remotes/origin/build/' + item) &&
		missingRef(cwd, 'refs/heads/build/' + item)
	);
}

function uiHost(
	outDir: string,
	mode: string,
	inputs: Record<string, unknown>
): FactoryOutsideAdapter {
	const cwd = process.cwd();
	const host = hostOutsideAdapter(cwd, outDir);
	const adapter = inputs['no-publish'] ? localHost(host) : host;
	if (mode !== 'build') return adapter;
	const { item, name: buildName, planPath, planCommit, planSha256, approvedPlan } = inputs;
	const pins = { item, buildName, planPath, planCommit, planSha256, approvedPlan };
	return async (family, action, request) => {
		if (family === 'target' && action === 'prepare') {
			const { targets, plan } = request;
			return adapter(family, action, { targets, plan, ...pins });
		}
		// The validator sends only item and source. Report fresh status without inventing a receipt.
		if (
			inputs.mode === 'create' &&
			family === 'receipt' &&
			action === 'read' &&
			freshStart(cwd, inputs, request)
		)
			return { ok: true, status: 'fresh' };
		return adapter(family, action, request);
	};
}

function localHost(host: FactoryOutsideAdapter): FactoryOutsideAdapter {
	return async (family, action, request) => {
		const [target, operation] = FAMILY_ALIASES[family] ?? [family, action];
		if (
			(target === 'git' && ['push', 'push-branch', 'push-build-branch'].includes(operation)) ||
			(target === 'registry' && operation === 'push')
		) {
			return {
				ok: true,
				pushed: false,
				branch: request.branch,
				ref: request.ref ?? request.branch
			};
		}
		return host(family, action, request);
	};
}

export async function runUiCommand(kind: BuildKind, name: string, options: BuildOptions) {
	const mock = offline(options);
	const budgetUsd = Number(options.budgetUsd ?? 5);
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0)
		throw new ExpectedCliError('Budget must be a positive finite number.');
	const mode = uiMode(options);
	const factory = factories[mode];
	const inputs: Record<string, unknown> = request(kind, name, options, { mock, budget: budgetUsd });
	checkHubDesign(mode, options, inputs);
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
	return mode === 'build'
		? recordBuild(String(inputs.item ?? randomUUID()), mock, receipt)
		: receipt;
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

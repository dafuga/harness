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
import { designInputs } from './uiDesignRun';
import { runFactoryOnBuildHost, smokeRemoteBuildHost } from './factoryRunRemoteBuildHost';
import { ensureInitialLiveBuildReceipt } from './uiInitialBuildReceipt';

const factories = { design: 'UIDesignFactory', plan: 'UIPlanFactory', build: 'UIBuildFactory' };
const root = builtinFactoryRoot();

const ALLOWED_UI_CLI_INPUT_KEYS = new Set([
	'approvedPlan', 'planPath', 'planCommit', 'planSha256', 'uiTheme', 'projectId',
	'from', 'parts', 'mode', 'target', 'concurrency', 'item', 'trackerItem', 'name',
	'kind', 'budget', 'goal', 'spec', 'brief', 'manifestPath', 'manifest', 'wiringPath',
	'filterRules', 'reusedComponents', 'video', 'designTier', 'canvas', 'publish',
	'--publish', 'no-publish', '--no-publish', '--shared-only', '--mock', 'target name',
	'budget USD'
]);

/** Refuse unknown --input key=value names loudly instead of silently ignoring them. */
export function assertKnownUiCliInputs(rawInputs?: readonly string[]): void {
	for (const pair of rawInputs ?? []) {
		const at = pair.indexOf('=');
		const key = (at < 0 ? pair : pair.slice(0, at)).trim();
		if (!ALLOWED_UI_CLI_INPUT_KEYS.has(key)) {
			const hint = /coord|finding|review|req/i.test(key)
				? ' Use --findings-file <path> to pass coordinator requirements/findings.'
				: '';
			throw new ExpectedCliError(`Unknown --input key "${key}".${hint}`);
		}
	}
}

function request(
	kind: BuildKind,
	name: string,
	options: BuildOptions,
	context: { mock: boolean; budget: number }
) {
	assertKnownUiCliInputs(options.input);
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
	if (options.design) return designInputs(options, supplied, { name, budget, item });
	if (options.plan) {
		const explicitNoPublish =
			options.publish === false ||
			supplied['no-publish'] === true ||
			supplied['--no-publish'] === true;
		const explicitPublish =
			options.publish === true ||
			supplied.publish === true ||
			supplied['--publish'] === true;
		return {
			'target name': name,
			'budget USD': budget,
			'--mock': mock,
			'no-publish': explicitNoPublish || !explicitPublish,
			...(options.manifest ? { manifestPath: options.manifest } : {}),
			...(options.sharedOnly ? { '--shared-only': true } : {})
		};
	}
	return buildInputs(options, supplied, name, kind);
}
function planParts(supplied: Record<string, unknown>) {
	const plan = supplied.approvedPlan;
	if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return undefined;
	const parts = (plan as Record<string, unknown>).parts;
	return Array.isArray(parts) ? parts : undefined;
}
function firstDefined(...values: unknown[]) {
	return values.find((value) => value != null);
}
function buildInputs(
	options: BuildOptions,
	supplied: Record<string, unknown>,
	name: string,
	kind: BuildKind
) {
	return {
		from: firstDefined(supplied.from, supplied.planCommit, 'HEAD'),
		parts: firstDefined(options.parts, supplied.parts, planParts(supplied), [name]),
		mode: firstDefined(options.mode, supplied.mode, 'create'),
		target: firstDefined(options.target, supplied.target, kind),
		concurrency: supplied.concurrency ?? 1,
		...(options.manifest ? { manifestPath: options.manifest } : {})
	};
}

function parseBudgetUsd(value: unknown) {
	const budgetUsd = Number(value ?? 5);
	if (Number.isFinite(budgetUsd) && budgetUsd > 0) return budgetUsd;
	throw new ExpectedCliError('Budget must be a positive finite number.');
}

export async function runUiCommand(kind: BuildKind, name: string, options: BuildOptions) {
	const mock = offline(options);
	const budgetUsd = parseBudgetUsd(options.budgetUsd);
	const mode = uiMode(options);
	const factory = factories[mode];
	const inputs = request(kind, name, options, { mock, budget: budgetUsd });
	const flow = options.flow ?? selectFlow(options, mock);
	const outDir = resolve(options.out ?? join('output', 'factory-runs', factory, randomUUID()));
	if (options.buildHost) {
		if (mode !== 'build') {
			throw new ExpectedCliError('--build-host is only supported for live UI builds (not --design or --plan).');
		}
		if (mock) {
			throw new ExpectedCliError('--build-host cannot be combined with --mock.');
		}
		const remoteModel =
			factoryCommandModel({ ...options, model: options.model ?? 'gemini-4-hydrogen:medium' }) ??
			'gemini-4-hydrogen:medium';
		const trackerItem = typeof inputs.item === 'string' ? inputs.item : undefined;
		const remoteOpts = {
			host: options.buildHost,
			factoryName: factory,
			outDir,
			model: remoteModel,
			modelReason: options.modelReason,
			expectedCommit: options.commit,
			flow,
			findingsFile: options.findingsFile,
			baseDir: options.base,
			trackerItem,
			budgetUsd,
			prepareUiBuildBranch: true,
			inputs,
			cwd: process.cwd()
		};
		if (options.smoke) {
			const smokeResult = await smokeRemoteBuildHost(remoteOpts);
			if (!smokeResult.ok) process.exitCode = 1;
			return smokeResult;
		}
		const receipt = await runFactoryOnBuildHost(remoteOpts);
		if (receipt.status === 'failed') process.exitCode = 1;
		return recordBuild(String(inputs.item ?? randomUUID()), mock, receipt);
	}
	const model = factoryCommandModel(options);
	const fixture = readJsonFile(options.fixture) as FactoryRunOptions['fixture'];
	if (mode === 'build' && !mock) await ensureInitialLiveBuildReceipt(process.cwd(), name, inputs);
	const receipt = await runFactory(factory, {
		uiProjectRoot: process.cwd(),
		root,
		outDir,
		flow,
		inputs,
		mock,
		budgetUsd,
		model,
		modelReason: options.modelReason,
		maxModel: options.maxModel,
		findingsFile: options.findingsFile,
		fixture,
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

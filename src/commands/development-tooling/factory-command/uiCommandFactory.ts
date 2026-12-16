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
			'page-name': name,
			'canvas-name': options.canvas ?? supplied['canvas-name'] ?? name,
			'budget-usd': budget,
			'tracker-item': item
		};
	if (options.plan)
		return {
			...comparisonInput(options, supplied),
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

function uiHost(outDir: string, local: boolean): FactoryOutsideAdapter {
	const host = hostOutsideAdapter(process.cwd(), outDir);
	if (!local) return host;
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
		model: factoryCommandModel(options),
		maxModel: options.maxModel,
		fixture: readJsonFile(options.fixture) as FactoryRunOptions['fixture'],
		outsideAdapter: mock ? undefined : uiHost(outDir, inputs['no-publish'])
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

function comparisonInput(options: BuildOptions, supplied: Record<string, unknown>) {
	const key = 'earlier approved board';
	const aliases = [key, 'earlierApprovedBoard', 'earlier_approved_board', 'approvedBoard'];
	const existing = aliases.find((name) => Object.hasOwn(supplied, name));
	if (!existing) {
		if ((options.mode ?? supplied.mode) !== 'create') return {};
		return {
			[key]: { applicable: false, reason: 'New page or component. No earlier board to compare.' }
		};
	}
	const value = supplied[existing];
	if (typeof value !== 'string' || !value.trimStart().startsWith('{')) return {};
	try {
		return { [key]: JSON.parse(value) };
	} catch {
		throw new ExpectedCliError(
			'Invalid earlier approved board JSON. Use --inputs with the reviewed board.'
		);
	}
}

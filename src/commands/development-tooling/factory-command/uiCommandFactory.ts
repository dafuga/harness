// @harness-uid u_kw7hf3onif
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { ExpectedCliError } from '../../../core/errors';
import type { BuildKind, BuildOptions } from '../build-command/buildStages.types';
import { recordBuild } from './uiBuildReceipt';
import { runFactory } from './factoryRunRunner';
import { runInputs, readJsonFile } from './registerFactoryRun';
import type { FactoryRunOptions } from './factoryRun.types';
import { hostOutsideAdapter } from './factoryRunAdapters';

const factories = { design: 'UIDesignFactory', plan: 'UIPlanFactory', build: 'UIBuildFactory' };
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

function request(
	kind: BuildKind,
	name: string,
	options: BuildOptions,
	mock: boolean,
	budget: number
) {
	const supplied = runInputs(options);
	const item = options.item ?? options.from ?? supplied.item;
	const common = { ...supplied, kind, name, ...(item ? { item, trackerItem: item } : {}), budget };
	if (options.design)
		return {
			...common,
			'page-name': name,
			'canvas-name': options.canvas ?? supplied['canvas-name'] ?? name,
			'budget-usd': budget,
			'tracker-item': item,
			'no-publish': options.publish === false || supplied['no-publish'] === true
		};
	if (options.plan)
		return {
			...common,
			'target name': name,
			'budget USD': budget,
			'--mock': mock,
			...(options.manifest ? { manifestPath: options.manifest } : {}),
			...(options.sharedOnly ? { '--shared-only': true } : {})
		};
	return {
		...common,
		mode: options.mode ?? supplied.mode ?? 'create',
		target: options.target ?? supplied.target ?? kind,
		concurrency: supplied.concurrency ?? 1
	};
}

export async function runUiCommand(kind: BuildKind, name: string, options: BuildOptions) {
	const mock = options.mock === true || process.env.HARNESS_BUILD_MOCK === '1';
	const budgetUsd = Number(options.budgetUsd ?? 5);
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0)
		throw new ExpectedCliError('Budget must be a positive finite number.');
	const mode = options.design ? 'design' : options.plan ? 'plan' : 'build';
	const factory = factories[mode];
	const inputs = request(kind, name, options, mock, budgetUsd);
	const flow =
		options.flow ??
		(options.design
			? 'main-design-and-publish'
			: options.plan
				? options.sharedOnly
					? 'plan-ui-shared-only'
					: mock
						? 'plan-ui-mock'
						: 'plan-ui'
				: 'build-approved-ui-page');
	const outDir = resolve(options.out ?? join('output', 'factory-runs', factory, randomUUID()));
	const receipt = await runFactory(factory, {
		root,
		outDir,
		flow,
		inputs,
		mock,
		budgetUsd,
		model: options.model,
		maxModel: options.maxModel,
		fixture: readJsonFile(options.fixture) as FactoryRunOptions['fixture'],
		outsideAdapter: mock ? undefined : hostOutsideAdapter(process.cwd(), outDir)
	});
	if (receipt.status === 'failed') process.exitCode = 1;
	return mode === 'build'
		? recordBuild(String(inputs.item ?? randomUUID()), mock, receipt)
		: receipt;
}

// @harness-uid u_mxkjzo6o2w
import { appendChildUsage } from './factoryRunUsage';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type {
	FactoryCallFactoryCaller,
	FactoryCallFactoryRequest,
	FactoryRunOptions,
	FactoryRunReceipt
} from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { uiTestChild } from './factoryRunUiModuleTests';
import { runModuleUnitTestFactory } from './moduleUnitTestFactory';
import { collectDesignSourcesSnapshot, collectRepoSnapshot } from './factoryReferenceSnapshot';
import { refCheckFailure } from './factoryReferencePages';
import type { runFactory } from './factoryRunRunner';
import {
	finishFactoryCalls,
	stepFactoryCalls as createStepFactoryCalls
} from './factoryRunStepCalls';

export { finishFactoryCalls };

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function subFactoryExists(root: string, name: string): boolean {
	const design = join(root, 'designs', 'factories', name, 'factory.json');
	return existsSync(design) && existsSync(join(root, 'output', 'built-factories', name, 'steps'));
}

function pickString(...values: unknown[]): string | undefined {
	return values.find((v): v is string => typeof v === 'string');
}

function collectSourceNames(ds: Record<string, unknown>): string[] {
	const list = (key: string) =>
		Array.isArray(ds[key])
			? (ds[key] as Array<{ source?: string }>).map((f) => f.source ?? '')
			: [];
	const hub = ds.hubContracts as { source?: string } | undefined;
	return [...list('prototypeFiles'), ...(hub?.source ? [hub.source] : []), ...list('designSheets')];
}

function referenceCheckInputs(
	cfg: FactoryRunConfig,
	options: FactoryRunOptions,
	request: FactoryCallFactoryRequest
): Record<string, unknown> {
	const projectRoot = options.uiProjectRoot ?? cfg.root;
	const prototypePath = pickString(request.inputs.prototype, request.inputs.prototypePath);
	const manifestPath = pickString(request.inputs.manifestPath, request.inputs.manifest);
	const designSources = (request.inputs['design-sources'] ??
		collectDesignSourcesSnapshot({ root: projectRoot, prototypePath, manifestPath })) as Record<
		string,
		unknown
	>;
	const target =
		pickString(request.inputs.target, request.inputs['target name'], request.inputs.name) ?? '';
	return {
		'design-sources': designSources,
		'repo-snapshot': request.inputs['repo-snapshot'] ?? collectRepoSnapshot(projectRoot),
		target,
		phase: pickString(request.inputs.phase) ?? 'cli',
		'checked-sources': collectSourceNames(designSources)
	};
}

function buildSubFactoryInputs(
	mode: 'mock' | 'live',
	parentName: string,
	request: FactoryCallFactoryRequest
): Record<string, unknown> {
	if (request.factory !== 'TestFactory') return { ...request.inputs, mode };
	const sampleInput =
		request.inputs.sampleInput && typeof request.inputs.sampleInput === 'object'
			? { content: 'ok', ...(request.inputs.sampleInput as Record<string, unknown>) }
			: { content: 'ok', item: parentName, environment: mode };
	return {
		...request.inputs,
		targetType: request.inputs.targetType ?? 'factory',
		targetPath: request.inputs.targetPath ?? `designs/factories/${parentName}/factory.json`,
		sampleInput,
		mode,
		budgetUsd: mode === 'live' ? (request.budgetUsd ?? 0.5) : 0
	};
}

function childTarget(
	cfg: FactoryRunConfig,
	options: FactoryRunOptions,
	request: FactoryCallFactoryRequest,
	mode: 'mock' | 'live'
) {
	if (
		cfg.spec.name === 'UIBuildFactory' &&
		request.factory === 'TestFactory' &&
		(!cfg.mock || options.testActions?.has('test-factory:invoke'))
	) {
		const out = join(cfg.outDir, 'sub-factories', request.factory, mode);
		const ui = uiTestChild(request.inputs, mode === 'live' ? out : undefined);
		const budgetUsd = mode === 'mock' ? 0 : request.budgetUsd;
		return { ...ui, inputs: { ...ui.inputs, mode, budgetUsd } };
	}
	const inputs =
		request.factory === 'FactoryReferenceCheckFactory'
			? referenceCheckInputs(cfg, options, request)
			: buildSubFactoryInputs(mode, cfg.spec.name, request);
	return {
		inputs,
		outsideAdapter: options.outsideAdapter,
		testActions: options.testActions ? new Set<string>() : undefined,
		checked: () => true
	};
}

function defaultChildFlow(factory: string, isMock: boolean, explicit?: string) {
	if (explicit) return explicit;
	if (factory === 'TestFactory') return isMock ? 'mock-test' : 'ai-test';
	return factory === 'FactoryReferenceCheckFactory' ? 'check-factory-references' : undefined;
}

function assertRefCheckPassed(
	factory: string,
	childBag: Record<string, unknown>,
	parent: { name: string; bag: Record<string, unknown> }
) {
	if (factory !== 'FactoryReferenceCheckFactory') return;
	const msg = refCheckFailure(childBag, parent);
	if (msg) throw coded('FACTORY_REFERENCE_CHECK_FAILED', msg);
}

async function runSingleSubMode(
	deps: {
		cfg: FactoryRunConfig;
		ctx: FactoryRunContext;
		options: FactoryRunOptions;
		runChild: typeof runFactory;
	},
	request: FactoryCallFactoryRequest,
	mode: 'mock' | 'live'
): Promise<FactoryRunReceipt> {
	const isMock = mode === 'mock';
	const flow = defaultChildFlow(request.factory, isMock, request.flow);
	const target = childTarget(deps.cfg, deps.options, request, mode);
	const childBag: Record<string, unknown> = {};
	const childReceipt = await deps.runChild(request.factory, {
		root: deps.cfg.root,
		outDir: join(deps.cfg.outDir, 'sub-factories', request.factory, mode),
		mock: isMock,
		flow,
		budgetUsd: isMock ? undefined : (request.budgetUsd ?? 0.5),
		inputs: target.inputs,
		model: deps.options.model,
		maxModel: deps.options.maxModel,
		env: deps.options.env,
		modelCaller: deps.options.modelCaller,
		museAdapter: deps.options.museAdapter,
		outsideAdapter: target.outsideAdapter,
		testActions: target.testActions,
		sleep: deps.options.sleep,
		onStepOutput: (_stepId, out) => {
			if (request.factory === 'FactoryReferenceCheckFactory') Object.assign(childBag, out);
		}
	});
	deps.ctx.tally.costUsd += childReceipt.costUsd;
	deps.ctx.tally.paidCalls += childReceipt.paidCalls;
	deps.ctx.tally.modelCalls += childReceipt.modelCalls;
	appendChildUsage(deps.ctx.tally, childReceipt.tokenUsage);
	assertRefCheckPassed(request.factory, childBag, { name: deps.cfg.spec.name, bag: deps.ctx.bag });
	if (childReceipt.status !== 'passed' || !target.checked()) {
		throw coded(
			'E_SUB_FACTORY_FAILED',
			`Sub-factory ${request.factory} (${mode}) failed at ${childReceipt.stoppedAt ?? 'unknown step'}`
		);
	}
	return childReceipt;
}

function validateUiCall(cfg: FactoryRunConfig, request: FactoryCallFactoryRequest) {
	if (cfg.spec.name !== 'UIBuildFactory' || request.factory !== 'TestFactory') return;
	const both = isDeepStrictEqual(request.modes, ['mock', 'live']);
	if (request.flow || request.budgetUsd !== 0.5 || (!cfg.mock && !both))
		throw coded('E_SUB_FACTORY_FAILED', 'Invalid UI TestFactory modes or budget');
}

async function missingChild(
	cfg: FactoryRunConfig,
	options: FactoryRunOptions,
	request: FactoryCallFactoryRequest,
	modes: Array<'mock' | 'live'>
) {
	if (request.factory !== 'ModuleUnitTestFactory')
		throw coded('E_SUB_FACTORY_FAILED', 'Missing sub-factory ' + request.factory);
	if (cfg.spec.name === 'UIBuildFactory') {
		if (cfg.mock && !options.testActions?.has('module-tests:invoke'))
			return { factory: request.factory, modes, status: 'scripted' };
		if (typeof request.inputs['ui-part-code'] !== 'string')
			throw coded('MODULE_UNIT_TESTS_FAILED', 'Missing generated UI bundle');
	}
	return runModuleUnitTestFactory(request, modes);
}

/** Run built children in the declared modes. Only ModuleUnitTestFactory has a built-in fallback. */
export function createSubFactoryCaller(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	options: FactoryRunOptions,
	runChild: typeof runFactory
): FactoryCallFactoryCaller {
	const deps = { cfg, ctx, options, runChild };
	return async (request) => {
		const requested: Array<'mock' | 'live'> = request.modes?.length ? request.modes : ['live'];
		const modes: Array<'mock' | 'live'> = cfg.mock ? ['mock'] : requested;
		validateUiCall(cfg, request);
		if (!subFactoryExists(cfg.root, request.factory))
			return missingChild(cfg, options, request, modes);
		const receipts: Record<string, FactoryRunReceipt> = {};
		let costUsd = 0;
		let paidCalls = 0;
		for (const mode of modes) {
			const receipt = await runSingleSubMode(deps, request, mode);
			receipts[mode] = receipt;
			costUsd += receipt.costUsd;
			paidCalls += receipt.paidCalls;
		}
		return { status: 'passed', factory: request.factory, modes, receipts, costUsd, paidCalls };
	};
}

/** Keep child evidence local to one step, outside the JSON request and model facts. */
export function stepFactoryCalls(...args: Parameters<typeof createSubFactoryCaller>) {
	return createStepFactoryCalls(args, args[2].callFactory ?? createSubFactoryCaller(...args));
}

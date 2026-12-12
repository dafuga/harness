// @harness-uid u_mxkjzo6o2w
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type {
	FactoryCallFactoryCaller,
	FactoryCallFactoryRequest,
	FactoryRunOptions,
	FactoryOutsideAdapter,
	FactoryRunReceipt
} from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { bindUiTestChild, uiTestChild } from './factoryRunUiModuleTests';
import { runModuleUnitTestFactory } from './moduleUnitTestFactory';

type RunFactoryFn = (name: string, options: FactoryRunOptions) => Promise<FactoryRunReceipt>;

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function subFactoryExists(root: string, name: string): boolean {
	return (
		existsSync(join(root, 'designs', 'factories', name, 'factory.json')) &&
		existsSync(join(root, 'output', 'built-factories', name, 'steps'))
	);
}

function defaultFlowFor(
	factory: string,
	mode: 'mock' | 'live',
	requested?: string
): string | undefined {
	if (requested) return requested;
	if (factory !== 'TestFactory') return undefined;
	return mode === 'mock' ? 'mock-test' : 'ai-test';
}

function buildSubFactoryInputs(
	factory: string,
	mode: 'mock' | 'live',
	parentName: string,
	request: FactoryCallFactoryRequest
): Record<string, unknown> {
	if (factory !== 'TestFactory') return { ...request.inputs, mode };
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
		return {
			...ui,
			inputs: { ...ui.inputs, mode, budgetUsd: mode === 'mock' ? 0 : request.budgetUsd }
		};
	}
	return {
		inputs: buildSubFactoryInputs(request.factory, mode, cfg.spec.name, request),
		outsideAdapter: options.outsideAdapter,
		testActions: options.testActions ? new Set<string>() : undefined,
		checked: () => true
	};
}

async function runSingleSubMode(
	deps: {
		cfg: FactoryRunConfig;
		ctx: FactoryRunContext;
		options: FactoryRunOptions;
		runChild: RunFactoryFn;
	},
	request: FactoryCallFactoryRequest,
	mode: 'mock' | 'live'
): Promise<FactoryRunReceipt> {
	const isMock = mode === 'mock';
	const target = childTarget(deps.cfg, deps.options, request, mode);
	const childReceipt = await deps.runChild(request.factory, {
		root: deps.cfg.root,
		outDir: join(deps.cfg.outDir, 'sub-factories', request.factory, mode),
		mock: isMock,
		flow: defaultFlowFor(request.factory, mode, request.flow),
		budgetUsd: isMock ? undefined : (request.budgetUsd ?? 0.5),
		inputs: target.inputs,
		model: deps.options.model,
		maxModel: deps.options.maxModel,
		env: deps.options.env,
		modelCaller: deps.options.modelCaller,
		museAdapter: deps.options.museAdapter,
		outsideAdapter: target.outsideAdapter,
		testActions: target.testActions,
		sleep: deps.options.sleep
	});
	deps.ctx.tally.costUsd += childReceipt.costUsd;
	deps.ctx.tally.paidCalls += childReceipt.paidCalls;
	deps.ctx.tally.modelCalls += childReceipt.modelCalls;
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
	const modes = request.modes ?? [];
	if (
		request.flow ||
		request.budgetUsd !== 0.5 ||
		(!cfg.mock && (modes.length !== 2 || modes[0] !== 'mock' || modes[1] !== 'live'))
	)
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

/**
 * Default sub-factory caller for `call-factory` steps ("one factory using another").
 * Runs built sub-factories (e.g. TestFactory) via `runFactory` in mock and/or capped live mode,
 * or runs module unit-test contracts when targeting a module factory like ModuleUnitTestFactory.
 */
export function createSubFactoryCaller(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	options: FactoryRunOptions,
	runChild: RunFactoryFn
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
export function stepFactoryCalls(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	options: FactoryRunOptions,
	runChild: RunFactoryFn
) {
	const ui = cfg.spec.name === 'UIBuildFactory';
	const caller = options.callFactory ?? createSubFactoryCaller(cfg, ctx, options, runChild);
	let called = false;
	let child: Record<string, unknown> | undefined;
	let verified: Record<string, unknown> | undefined;
	const callFactory: FactoryCallFactoryCaller = async (request) => {
		called = true;
		const result = await caller(request);
		if (ui && request.factory === 'TestFactory') {
			if (options.callFactory)
				throw coded('E_SUB_FACTORY_FAILED', 'Expected runner-owned TestFactory receipts');
			child = result;
		}
		return result;
	};
	const outsideAdapter: FactoryOutsideAdapter = async (family, action, request) => {
		if (!ui || family + ':' + action !== 'test-factory:invoke')
			return ctx.outsideAdapter(family, action, request);
		if (cfg.mock && !called) {
			const declared = cfg.spec.steps.find((step) => step.id === 'run-test-factory')?.callFactory;
			if (declared?.factory === 'TestFactory') await callFactory({ ...declared, inputs: ctx.bag });
		}
		if (!child || verified)
			throw coded('E_SUB_FACTORY_FAILED', 'Expected fresh TestFactory receipts');
		verified = await ctx.outsideAdapter(family, action, bindUiTestChild(request, child, ctx.bag));
		return verified;
	};
	return { callFactory, outsideAdapter, called: () => called, verified: () => verified };
}

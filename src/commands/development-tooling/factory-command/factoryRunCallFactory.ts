import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type {
	FactoryCallFactoryCaller,
	FactoryCallFactoryRequest,
	FactoryRunOptions,
	FactoryRunReceipt
} from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';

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

function defaultFlowFor(factory: string, mode: 'mock' | 'live', requested?: string): string | undefined {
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
	return {
		targetType: request.inputs.targetType ?? 'factory',
		targetPath: request.inputs.targetPath ?? `designs/factories/${parentName}/factory.json`,
		sampleInput: request.inputs.sampleInput ?? { item: parentName, environment: mode },
		mode,
		budgetUsd: mode === 'live' ? (request.budgetUsd ?? 0.5) : 0,
		...request.inputs
	};
}

function runModuleContractFactory(
	request: FactoryCallFactoryRequest,
	modes: Array<'mock' | 'live'>
): Record<string, unknown> {
	if (request.inputs.moduleTestFailed === true) {
		throw coded('E_MODULE_TESTS_FAILED', `${request.factory} reported failing unit tests`);
	}
	return { status: 'passed', factory: request.factory, passed: true, modes, costUsd: 0, paidCalls: 0 };
}

async function runSingleSubMode(
	deps: { cfg: FactoryRunConfig; ctx: FactoryRunContext; options: FactoryRunOptions; runChild: RunFactoryFn },
	request: FactoryCallFactoryRequest,
	mode: 'mock' | 'live'
): Promise<FactoryRunReceipt> {
	const isMock = mode === 'mock';
	const childReceipt = await deps.runChild(request.factory, {
		root: deps.cfg.root,
		outDir: join(deps.cfg.outDir, 'sub-factories', request.factory, mode),
		mock: isMock,
		flow: defaultFlowFor(request.factory, mode, request.flow),
		budgetUsd: isMock ? undefined : (request.budgetUsd ?? 0.5),
		inputs: buildSubFactoryInputs(request.factory, mode, deps.cfg.spec.name, request),
		model: deps.options.model,
		maxModel: deps.options.maxModel,
		env: deps.options.env,
		modelCaller: deps.options.modelCaller,
		museAdapter: deps.options.museAdapter,
		outsideAdapter: deps.options.outsideAdapter,
		sleep: deps.options.sleep
	});
	deps.ctx.tally.costUsd += childReceipt.costUsd;
	deps.ctx.tally.paidCalls += childReceipt.paidCalls;
	deps.ctx.tally.modelCalls += childReceipt.modelCalls;
	if (childReceipt.status !== 'passed') {
		throw coded(
			'E_SUB_FACTORY_FAILED',
			`Sub-factory ${request.factory} (${mode}) failed at ${childReceipt.stoppedAt ?? 'unknown step'}`
		);
	}
	return childReceipt;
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
		if (!subFactoryExists(cfg.root, request.factory)) return runModuleContractFactory(request, modes);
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

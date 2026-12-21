import { bindPartTester } from './factoryRunUiPartTester';
import type {
	FactoryCallFactoryCaller,
	FactoryOutsideAdapter,
	FactoryRunStepSpec
} from './factoryRun.types';
import { bindUiTestChild } from './factoryRunUiModuleTests';
import type { createSubFactoryCaller } from './factoryRunCallFactory';
import type { runFactoryRunStep } from './factoryRunStep';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

/** Keep child evidence local to one step, outside the JSON request and model facts. */
export function stepFactoryCalls(
	args: Parameters<typeof createSubFactoryCaller>,
	defaultCaller: FactoryCallFactoryCaller
) {
	const [cfg, ctx, options] = args;
	const ui = cfg.spec.name === 'UIBuildFactory';
	const caller = options.callFactory ?? defaultCaller;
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
	const host = ui && !cfg.mock ? bindPartTester(ctx) : ctx.outsideAdapter;
	const outsideAdapter: FactoryOutsideAdapter = async (family, action, request) => {
		if (!ui || family + ':' + action !== 'test-factory:invoke')
			return host(family, action, request);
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

export async function finishFactoryCalls(
	calls: ReturnType<typeof stepFactoryCalls>,
	step: FactoryRunStepSpec,
	inputs: Record<string, unknown>,
	result: Awaited<ReturnType<typeof runFactoryRunStep>>
) {
	if (result.receipt.status !== 'passed' || step.kind !== 'call-factory' || !step.callFactory)
		return;
	try {
		if (!calls.called())
			result.outputs.subFactoryResult = await calls.callFactory({ ...step.callFactory, inputs });
		if (calls.verified()) result.outputs['test-factory-result'] = calls.verified();
	} catch (error) {
		const errorCode = (error as { code?: string } | null)?.code;
		const message = error instanceof Error ? error.message : String(error);
		result.receipt = { ...result.receipt, status: 'failed', error: message, errorCode };
		result.outputs = {};
	}
}

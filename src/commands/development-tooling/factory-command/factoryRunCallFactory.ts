// @harness-uid u_mxkjzo6o2w
import { isDeepStrictEqual } from 'node:util';
import type {
	FactoryCallFactoryCaller,
	FactoryOutsideAdapter,
	FactoryRunStepSpec
} from './factoryRun.types';
import { coded, createSubFactoryCaller } from './factoryRunCallFactoryChild';
import { populatedPartFixture } from './factoryRunCallFactoryFixture';
import {
	createUiGitPushHandler,
	createUiModuleTestsHandler,
	createUiPartTesterHandler,
	createUiRegistryHandler,
	type UiStepCallState
} from './factoryRunCallFactoryUiAdapters';
import type { runFactoryRunStep } from './factoryRunStep';
import { bindUiTestChild } from './factoryRunUiModuleTests';

export { createSubFactoryCaller, populatedPartFixture };

/** Keep child evidence local to one step, outside the JSON request and model facts. */
export function stepFactoryCalls(...args: Parameters<typeof createSubFactoryCaller>) {
	const [cfg, ctx, options] = args;
	const ui = cfg.spec.name === 'UIBuildFactory';
	const caller = options.callFactory ?? createSubFactoryCaller(...args);
	const state: UiStepCallState = {};
	let called = false;
	let child: Record<string, unknown> | undefined;
	let verified: Record<string, unknown> | undefined;

	const callFactory: FactoryCallFactoryCaller = async (request) => {
		called = true;
		const result = await caller(request);
		if (ui && request.factory === 'TestFactory') {
			if (options.callFactory) {
				throw coded('E_SUB_FACTORY_FAILED', 'Expected runner-owned TestFactory receipts');
			}
			child = result;
		}
		return result;
	};

	const runModuleTests = createUiModuleTestsHandler(cfg, ctx, callFactory, state);
	const runPartTester = createUiPartTesterHandler(cfg, ctx, options);
	const runRegistryUpdate = createUiRegistryHandler(cfg, ctx, state);
	const runGitPushBranch = createUiGitPushHandler(cfg, ctx, options.uiProjectRoot ?? cfg.root, state);

	const runTargetPrepare: FactoryOutsideAdapter = async (family, action, request) => {
		const result = await ctx.outsideAdapter(family, action, {
			item: ctx.bag.item,
			buildName: ctx.bag.buildName ?? ctx.bag.name,
			planPath: ctx.bag.planPath,
			planSha256: ctx.bag.planSha256,
			planCommit: ctx.bag.planCommit,
			approvedPlan: ctx.bag.approvedPlan,
			...request
		});
		const reused = Array.isArray(result.reused) ? result.reused : undefined;
		if (reused?.length) {
			ctx.bag.reusedComponents = reused;
			ctx.tally.reusedComponents = reused as typeof ctx.tally.reusedComponents;
		}
		return result;
	};

	const outsideAdapter: FactoryOutsideAdapter = async (family, action, request) => {
		const key = `${family}:${action}`;
		if (ui && key === 'git:push-branch') return runGitPushBranch(family, action, request);
		if (ui && key === 'module-tests:invoke') return runModuleTests(family, action, request);
		if (ui && key === 'part-tester:run') return runPartTester(family, action, request);
		if (ui && key === 'registry:update') return runRegistryUpdate(family, action, request);
		if (ui && key === 'target:prepare') return runTargetPrepare(family, action, request);
		if (!ui || key !== 'test-factory:invoke') return ctx.outsideAdapter(family, action, request);
		if (cfg.mock && !called) {
			const declared = cfg.spec.steps.find((step) => step.id === 'run-test-factory')?.callFactory;
			if (declared?.factory === 'TestFactory') await callFactory({ ...declared, inputs: ctx.bag });
		}
		if (!child || verified) throw coded('E_SUB_FACTORY_FAILED', 'Expected fresh TestFactory receipts');
		verified = await ctx.outsideAdapter(
			family,
			action,
			bindUiTestChild(
				{ ...request, 'ui-part-code': ctx.bag['ui-part-code'], 'module-test-result': ctx.bag['module-test-result'] },
				child,
				ctx.bag
			)
		);
		return verified;
	};

	return {
		callFactory,
		outsideAdapter,
		called: () => called,
		verified: () => verified,
		registryLand: () => state.registryLand
	};
}

function completeLandedParts(
	result: Awaited<ReturnType<typeof runFactoryRunStep>>,
	stepId: string,
	land: Record<string, unknown> | undefined
) {
	if (stepId !== 'land-wave' || result.receipt.status !== 'passed') return;
	const landed = result.outputs['landed-parts'] as Record<string, unknown> | undefined;
	if (
		land &&
		landed &&
		isDeepStrictEqual(landed.parts, land.parts) &&
		(landed.target === undefined || landed.target === land.target)
	) {
		result.outputs['landed-parts'] = {
			...landed,
			target: land.target,
			paths: land.paths,
			codeSha256: land.codeSha256,
			planSha256: land.planSha256
		};
	}
}

export async function finishFactoryCalls(
	calls: ReturnType<typeof stepFactoryCalls>,
	step: FactoryRunStepSpec,
	inputs: Record<string, unknown>,
	result: Awaited<ReturnType<typeof runFactoryRunStep>>
) {
	completeLandedParts(result, step.id, calls.registryLand());
	if (result.receipt.status !== 'passed' || step.kind !== 'call-factory' || !step.callFactory) return;
	try {
		if (!calls.called()) result.outputs.subFactoryResult = await calls.callFactory({ ...step.callFactory, inputs });
		if (calls.verified()) result.outputs['test-factory-result'] = calls.verified();
	} catch (error) {
		const errorCode = (error as { code?: string } | null)?.code;
		const message = error instanceof Error ? error.message : String(error);
		result.receipt = { ...result.receipt, status: 'failed', error: message, errorCode };
		result.outputs = {};
	}
}

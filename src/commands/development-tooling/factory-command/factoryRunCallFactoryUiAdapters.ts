// @harness-uid u_mxkjzo6o2w
import { isDeepStrictEqual } from 'node:util';
import type {
	FactoryCallFactoryCaller,
	FactoryOutsideAdapter,
	FactoryRunOptions
} from './factoryRun.types';
import { coded } from './factoryRunCallFactoryChild';
import { populatedPartFixture } from './factoryRunCallFactoryFixture';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { bindUiModuleChild, checkedUiModuleResult } from './factoryRunUiModuleTests';
import { bindUiPartTester } from './factoryRunUiPartTester';
import { resolveTransportLockedFiles } from './factoryRunUiPartTrackerRunner';
import { resolveFilterRulesFromPlan } from './factoryRunUiFilterSweep';
import { bindUiRegistryChild, uiRegistryEvidence } from './factoryRunUiRegistryUpdate';
import {
	commitUiCompletedReceipt,
	commitUiWaveParts,
	hasLocalBranchRef,
	localBranchHash
} from './factoryRunUiWaveCommit';

export interface UiStepCallState {
	moduleChild?: Record<string, unknown>;
	moduleInputs?: Record<string, unknown>;
	moduleVerified?: Record<string, unknown>;
	registryLand?: Record<string, unknown>;
	waveCommit?: string;
}

const FORBIDDEN_TESTER_KEYS =
	'ui-part-code prepared-targets judge-rows module-test-result planCommit planSha256 planPath'.split(' ');

function declaredModuleModes(cfg: FactoryRunConfig): { modes: Array<'mock' | 'live'>; budgetUsd: number } {
	const declared = cfg.spec.steps.find((step) => step.id === 'run-module-unit-tests')?.callFactory;
	const modes =
		declared?.factory === 'ModuleUnitTestFactory' && declared.modes?.length
			? declared.modes
			: (['mock'] as Array<'mock' | 'live'>);
	const budgetUsd = declared?.factory === 'ModuleUnitTestFactory' ? (declared.budgetUsd ?? 0) : 0;
	return { modes, budgetUsd };
}

export function createUiModuleTestsHandler(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	callFactory: FactoryCallFactoryCaller,
	state: UiStepCallState
): FactoryOutsideAdapter {
	return async (_family, _action, request) => {
		const bundle = request.part;
		if (typeof bundle !== 'string' || bundle !== ctx.bag['ui-part-code']) {
			throw coded('MODULE_UNIT_TESTS_FAILED', 'Missing or mismatched generated UI bundle');
		}
		if (!state.moduleChild) {
			const { modes, budgetUsd } = declaredModuleModes(cfg);
			state.moduleInputs = { ...ctx.bag, 'ui-part-code': bundle, part: bundle };
			const result = await callFactory({
				factory: 'ModuleUnitTestFactory',
				modes,
				budgetUsd,
				inputs: state.moduleInputs
			});
			state.moduleChild = checkedUiModuleResult(result, state.moduleInputs, cfg.mock ? ['mock'] : modes);
		}
		if (!state.moduleChild || !state.moduleInputs || state.moduleVerified) {
			throw coded('TEST_FACTORY_FAILED', 'Expected fresh ModuleUnitTestFactory result');
		}
		state.moduleVerified = await ctx.outsideAdapter(
			'module-tests',
			'invoke',
			bindUiModuleChild(request, state.moduleChild, state.moduleInputs)
		);
		if (
			(state.moduleVerified.ok !== true && state.moduleVerified.passed !== true) ||
			(typeof state.moduleVerified.codeSha256 === 'string' &&
				state.moduleVerified.codeSha256 !== state.moduleChild.codeSha256)
		) {
			throw coded('TEST_FACTORY_FAILED', 'ModuleUnitTestFactory returned no pass result');
		}
		return state.moduleVerified;
	};
}

export function createUiPartTesterHandler(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	options: FactoryRunOptions
): FactoryOutsideAdapter {
	return async (family, action, request) => {
		if (cfg.mock && options.testActions?.has('part-tester:run')) {
			const result = await ctx.outsideAdapter(family, action, request);
			if (result.ok !== true || result.passed !== true) {
				throw coded('PART_REVIEW_FAILED', 'UI part tester returned no pass result');
			}
			return result;
		}
		for (const key of FORBIDDEN_TESTER_KEYS) {
			if (Object.hasOwn(request, key)) {
				throw coded('PART_REVIEW_FAILED', 'UI part tester does not accept caller-supplied runner inputs');
			}
		}
		const { modes } = declaredModuleModes(cfg);
		const populated = populatedPartFixture(
			ctx.bag.approvedPlan,
			request.part,
			request.target,
			ctx.bag.planSha256,
			ctx.bag['ui-part-code']
		);
		const filterRules = resolveFilterRulesFromPlan(ctx.bag.approvedPlan);
		const lockedFiles = resolveTransportLockedFiles(ctx.bag, request, cfg.root);
		const inputs = {
			planCommit: ctx.bag.planCommit,
			planSha256: ctx.bag.planSha256,
			...(ctx.bag.planPath !== undefined ? { planPath: ctx.bag.planPath } : {}),
			...(ctx.bag.uiTheme !== undefined ? { uiTheme: ctx.bag.uiTheme } : {}),
			...(filterRules !== undefined ? { filterRules } : {}),
			...(populated ? { state: populated.state, visualFixture: populated.visualFixture } : {}),
			...(lockedFiles ? { lockedFiles } : {}),
			'prepared-targets': ctx.bag['prepared-targets'],
			'judge-rows': ctx.bag['judge-rows'],
			'ui-part-code': ctx.bag['ui-part-code'],
			'module-test-result': ctx.bag['module-test-result']
		};
		checkedUiModuleResult(inputs['module-test-result'] as Record<string, unknown>, inputs, cfg.mock ? ['mock'] : modes);
		const result = await ctx.outsideAdapter('part-tester', 'run', bindUiPartTester(request, inputs));
		if (result.ok !== true || result.passed !== true) {
			throw coded('PART_REVIEW_FAILED', 'UI part tester returned no pass result');
		}
		return result;
	};
}

export function createUiRegistryHandler(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	state: UiStepCallState
): FactoryOutsideAdapter {
	return async (_family, _action, request) => {
		if (cfg.mock) return ctx.outsideAdapter('registry', 'update', request);
		const evidence = uiRegistryEvidence(ctx.bag);
		if (!isDeepStrictEqual(request.parts, evidence.parts)) {
			throw coded('E_BAD_ACTION_REQUEST', 'registry:update parts do not match the tested parts');
		}
		const verified = await ctx.outsideAdapter('registry', 'update', bindUiRegistryChild(request, evidence, ctx.bag));
		if (
			verified.ok !== true ||
			verified.codeSha256 !== evidence.codeSha256 ||
			verified.planSha256 !== evidence.planSha256 ||
			!isDeepStrictEqual(verified.paths, evidence.paths) ||
			!isDeepStrictEqual(verified.parts, evidence.parts)
		) {
			throw coded('E_BAD_ACTION_REQUEST', 'registry:update returned unverified evidence');
		}
		state.registryLand = verified;
		return verified;
	};
}

export function createUiGitPushHandler(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	projectRoot: string,
	state: UiStepCallState
): FactoryOutsideAdapter {
	return async (family, action, request) => {
		const branch = typeof request.branch === 'string' ? request.branch : '';
		let landedWave = false;
		if (!cfg.mock && branch && hasLocalBranchRef(projectRoot, branch)) {
			if (ctx.bag['test-factory-result'] && state.waveCommit) {
				await commitUiCompletedReceipt(projectRoot, branch, ctx.bag, state.waveCommit);
			} else if (ctx.bag['part-review-result'] && ctx.bag['ui-part-code'] && !state.waveCommit) {
				state.waveCommit = commitUiWaveParts(projectRoot, branch, ctx.bag).commit;
				landedWave = true;
			}
		}
		const pushed = await ctx.outsideAdapter(family, action, request);
		if (landedWave && branch) state.waveCommit = localBranchHash(projectRoot, branch) ?? state.waveCommit;
		return pushed;
	};
}

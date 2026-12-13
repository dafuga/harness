import type { FactoryCallFactoryConfig } from '../../../../packages/factory-runtime/src';
import {
	bindUiModuleChild,
	bindUiTestChild,
	checkedUiModuleResult
} from './factoryRunUiModuleTests';
import type { StepCallDeps } from './factoryRunCallFactoryStep.types';
import type { FactoryRunContext } from './factoryRunRunner.types';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function declaredCall(
	cfg: StepCallDeps['cfg'],
	stepId: string,
	factory: string
): FactoryCallFactoryConfig | undefined {
	const declared = cfg.spec.steps.find((step) => step.id === stepId)?.callFactory;
	if (declared?.factory !== factory) return undefined;
	return declared;
}

function moduleModes(declared: FactoryCallFactoryConfig | undefined): Array<'mock' | 'live'> {
	return declared?.modes?.length ? declared.modes : ['mock'];
}

function moduleBudget(declared: FactoryCallFactoryConfig | undefined): number | undefined {
	return declared ? declared.budgetUsd : 0;
}

function checkedBundle(deps: StepCallDeps, request: Record<string, unknown>) {
	const bundle = request.part;
	if (typeof bundle !== 'string' || bundle !== deps.ctx.bag['ui-part-code'])
		throw coded('MODULE_UNIT_TESTS_FAILED', 'Missing or mismatched generated UI bundle');
	return bundle;
}

async function ensureModuleChild(deps: StepCallDeps, bundle: string) {
	if (deps.state.moduleChild) return;
	const declared = declaredCall(deps.cfg, 'run-module-unit-tests', 'ModuleUnitTestFactory');
	const modes = moduleModes(declared);
	const moduleInputs = { ...deps.ctx.bag, 'ui-part-code': bundle, part: bundle };
	deps.state.moduleInputs = moduleInputs;
	const result = await deps.callFactory({
		factory: 'ModuleUnitTestFactory',
		modes,
		budgetUsd: moduleBudget(declared),
		inputs: moduleInputs
	});
	deps.state.moduleChild = checkedUiModuleResult(
		result,
		moduleInputs,
		deps.cfg.mock ? ['mock'] : modes
	);
}

function moduleResultPassed(
	verified: Record<string, unknown>,
	moduleChild: Record<string, unknown>
) {
	return (
		(verified.ok === true || verified.passed === true) &&
		(typeof verified.codeSha256 !== 'string' || verified.codeSha256 === moduleChild.codeSha256)
	);
}

async function verifyModuleChild(deps: StepCallDeps, request: Record<string, unknown>) {
	const moduleChild = deps.state.moduleChild;
	const moduleInputs = deps.state.moduleInputs;
	if (!moduleChild || !moduleInputs || deps.state.moduleVerified)
		throw coded('TEST_FACTORY_FAILED', 'Expected fresh ModuleUnitTestFactory result');
	deps.state.moduleVerified = await deps.ctx.outsideAdapter(
		'module-tests',
		'invoke',
		bindUiModuleChild(request, moduleChild, moduleInputs)
	);
	if (!moduleResultPassed(deps.state.moduleVerified, moduleChild))
		throw coded('TEST_FACTORY_FAILED', 'ModuleUnitTestFactory returned no pass result');
	return deps.state.moduleVerified;
}

async function invokeModuleTests(deps: StepCallDeps, request: Record<string, unknown>) {
	const bundle = checkedBundle(deps, request);
	await ensureModuleChild(deps, bundle);
	return verifyModuleChild(deps, request);
}

async function testedPartTester(deps: StepCallDeps, request: Record<string, unknown>) {
	if (!deps.cfg.mock || !deps.options.testActions?.has('part-tester:run')) return undefined;
	const result = await deps.ctx.outsideAdapter('part-tester', 'run', request);
	if (result.ok !== true || result.passed !== true)
		throw coded('PART_REVIEW_FAILED', 'UI part tester returned no pass result');
	return result;
}

function rejectPartTesterOverrides(request: Record<string, unknown>) {
	for (const key of 'ui-part-code prepared-targets judge-rows module-test-result planCommit planSha256'.split(
		' '
	)) {
		if (Object.hasOwn(request, key))
			throw coded(
				'PART_REVIEW_FAILED',
				'UI part tester does not accept caller-supplied runner inputs'
			);
	}
}

async function runPartTester(deps: StepCallDeps, request: Record<string, unknown>) {
	// Mock replay answers from scripts; only a testActions opt-in reaches
	// the test adapter above, which decides the pass/fail mapping.
	const tested = await testedPartTester(deps, request);
	if (tested) return tested;
	rejectPartTesterOverrides(request);
	const declared = declaredCall(deps.cfg, 'run-module-unit-tests', 'ModuleUnitTestFactory');
	const modes = moduleModes(declared);
	const inputs = {
		planCommit: deps.ctx.bag.planCommit,
		planSha256: deps.ctx.bag.planSha256,
		'prepared-targets': deps.ctx.bag['prepared-targets'],
		'judge-rows': deps.ctx.bag['judge-rows'],
		'ui-part-code': deps.ctx.bag['ui-part-code'],
		'module-test-result': deps.ctx.bag['module-test-result']
	};
	checkedUiModuleResult(
		inputs['module-test-result'] as Record<string, unknown>,
		inputs,
		deps.cfg.mock ? ['mock'] : modes
	);
	const { bindUiPartTester } = await import('./factoryRunUiPartTester');
	const result = await deps.ctx.outsideAdapter(
		'part-tester',
		'run',
		bindUiPartTester(request, inputs)
	);
	if (result.ok !== true || result.passed !== true)
		throw coded('PART_REVIEW_FAILED', 'UI part tester returned no pass result');
	return result;
}

function targetPrepareRequest(ctx: FactoryRunContext, request: Record<string, unknown>) {
	return {
		item: ctx.bag.item,
		buildName: ctx.bag.buildName ?? ctx.bag.name,
		planPath: ctx.bag.planPath,
		planSha256: ctx.bag.planSha256,
		planCommit: ctx.bag.planCommit,
		approvedPlan: ctx.bag.approvedPlan,
		...request
	};
}

async function ensureTestFactoryChild(deps: StepCallDeps) {
	if (!deps.cfg.mock || deps.state.called) return;
	const declared = declaredCall(deps.cfg, 'run-test-factory', 'TestFactory');
	if (declared) await deps.callFactory({ ...declared, inputs: deps.ctx.bag });
}

async function verifyTestChild(deps: StepCallDeps, request: Record<string, unknown>) {
	const child = deps.state.child;
	if (!child || deps.state.verified)
		throw coded('E_SUB_FACTORY_FAILED', 'Expected fresh TestFactory receipts');
	deps.state.verified = await deps.ctx.outsideAdapter(
		'test-factory',
		'invoke',
		bindUiTestChild(request, child, deps.ctx.bag)
	);
	return deps.state.verified;
}

/** Route one UI step's bound actions; every other action keeps the host adapter. */
export async function stepOutsideAdapter(
	deps: StepCallDeps,
	family: string,
	action: string,
	request: Record<string, unknown>
) {
	const key = family + ':' + action;
	if (deps.ui && key === 'module-tests:invoke') return invokeModuleTests(deps, request);
	if (deps.ui && key === 'part-tester:run') return runPartTester(deps, request);
	if (deps.ui && key === 'target:prepare')
		return deps.ctx.outsideAdapter(family, action, targetPrepareRequest(deps.ctx, request));
	if (!deps.ui || key !== 'test-factory:invoke')
		return deps.ctx.outsideAdapter(family, action, request);
	await ensureTestFactoryChild(deps);
	return verifyTestChild(deps, request);
}

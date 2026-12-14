// @harness-uid u_mxkjzo6o2w
import { appendChildUsage } from './factoryRunUsage';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { computeVisualFixtureSha256 } from './factoryRunUiVisualFixture';
import { sanitizeSamplePersonNames } from './uiWiringStateFixturesValue';
import type {
	FactoryCallFactoryCaller,
	FactoryCallFactoryRequest,
	FactoryRunOptions,
	FactoryOutsideAdapter,
	FactoryRunReceipt,
	FactoryRunStepSpec
} from './factoryRun.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import {
	bindUiModuleChild,
	bindUiTestChild,
	checkedUiModuleResult,
	uiTestChild
} from './factoryRunUiModuleTests';
import { runModuleUnitTestFactory } from './moduleUnitTestFactory';
import { bindUiRegistryChild, uiRegistryEvidence } from './factoryRunUiRegistryUpdate';
import {
	commitUiCompletedReceipt,
	commitUiWaveParts,
	hasLocalBranchRef,
	localBranchHash
} from './factoryRunUiWaveCommit';
function declaredPropNamesFromBundle(uiPartCode: unknown, target: string): Set<string> | undefined {
	if (typeof uiPartCode !== 'string') return undefined;
	try {
		const parsed = JSON.parse(uiPartCode) as { files?: Array<{ path?: string; content?: string }> };
		const file = parsed.files?.find((f) => f.path === target && typeof f.content === 'string');
		if (!file?.content) return undefined;
		const match = /let\s*\{([\s\S]*?)\}\s*(?::[\s\S]*?)?=\s*\$props\s*\(\s*\)/.exec(file.content);
		if (!match) return undefined;
		const names = new Set<string>();
		for (const part of match[1].split(',')) {
			const id = /^\s*([A-Za-z_$][\w$]*)/.exec(part)?.[1];
			if (id) names.add(id);
		}
		return names.size ? names : undefined;
	} catch {
		return undefined;
	}
}
/** Build a signed populated visualFixture from approvedPlan.uiWiring.states so part-tester never mounts empty. */
export function populatedPartFixture(
	approvedPlan: unknown,
	part: unknown,
	target: unknown,
	planSha256: unknown,
	uiPartCode?: unknown
): { state: string; visualFixture: Record<string, unknown> } | undefined {
	if (typeof part !== 'string' || typeof target !== 'string' || typeof planSha256 !== 'string') return undefined;
	if (!approvedPlan || typeof approvedPlan !== 'object' || Array.isArray(approvedPlan)) return undefined;
	const planObj = approvedPlan as Record<string, unknown>;
	const wiring =
		planObj.uiWiring && typeof planObj.uiWiring === 'object' && !Array.isArray(planObj.uiWiring)
			? (planObj.uiWiring as Record<string, unknown>)
			: planObj;
	const states = Array.isArray(wiring.states) ? wiring.states : [];
	const entry = states.find(
		(s) => s && typeof s === 'object' && !Array.isArray(s) && (s as Record<string, unknown>).name === 'populated'
	) as Record<string, unknown> | undefined;
	const fixtureProps =
		entry?.fixtureProps && typeof entry.fixtureProps === 'object' && !Array.isArray(entry.fixtureProps)
			? (entry.fixtureProps as Record<string, unknown>)
			: undefined;
	const rawProps =
		fixtureProps?.[target] && typeof fixtureProps[target] === 'object' && !Array.isArray(fixtureProps[target])
			? ({ ...(fixtureProps[target] as Record<string, unknown>) } as Record<string, unknown>)
			: undefined;
	if (!entry || !rawProps) return undefined;
	if (fixtureProps && target.includes('/pages/')) {
		const declared = declaredPropNamesFromBundle(uiPartCode, target);
		if (declared) {
			for (const [compPath, compVal] of Object.entries(fixtureProps)) {
				if (compPath === target || !compVal || typeof compVal !== 'object' || Array.isArray(compVal)) continue;
				for (const [k, v] of Object.entries(compVal as Record<string, unknown>)) {
					if (declared.has(k) && !Object.hasOwn(rawProps, k)) rawProps[k] = v;
				}
			}
		}
	}
	const props = sanitizeSamplePersonNames(rawProps);
	const state = 'populated';
	const designBindingSha256 = createHash('sha256').update(JSON.stringify(entry)).digest('hex');
	const bound = { part, target, state, planSha256, props, designBindingSha256 };
	return { state, visualFixture: { ...bound, visualFixtureSha256: computeVisualFixtureSha256(bound) } };
}

import type { runFactory } from './factoryRunRunner';
import type { runFactoryRunStep } from './factoryRunStep';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function subFactoryExists(root: string, name: string): boolean {
	const design = join(root, 'designs', 'factories', name, 'factory.json');
	return existsSync(design) && existsSync(join(root, 'output', 'built-factories', name, 'steps'));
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
	return {
		inputs: buildSubFactoryInputs(mode, cfg.spec.name, request),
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
		runChild: typeof runFactory;
	},
	request: FactoryCallFactoryRequest,
	mode: 'mock' | 'live'
): Promise<FactoryRunReceipt> {
	const isMock = mode === 'mock';
	let flow = request.flow;
	if (!flow && request.factory === 'TestFactory') flow = isMock ? 'mock-test' : 'ai-test';
	const target = childTarget(deps.cfg, deps.options, request, mode);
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
		sleep: deps.options.sleep
	});
	deps.ctx.tally.costUsd += childReceipt.costUsd;
	deps.ctx.tally.paidCalls += childReceipt.paidCalls;
	deps.ctx.tally.modelCalls += childReceipt.modelCalls;
	appendChildUsage(deps.ctx.tally, childReceipt.tokenUsage);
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
	const [cfg, ctx, options] = args;
	const ui = cfg.spec.name === 'UIBuildFactory';
	const caller = options.callFactory ?? createSubFactoryCaller(...args);
	let called = false;
	let child: Record<string, unknown> | undefined;
	let verified: Record<string, unknown> | undefined;
	let moduleChild: Record<string, unknown> | undefined;
	let moduleInputs: Record<string, unknown> | undefined;
	let moduleVerified: Record<string, unknown> | undefined;
	let registryLand: Record<string, unknown> | undefined;
	let waveCommit: string | undefined;
	const projectRoot = options.uiProjectRoot ?? cfg.root;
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
	const runModuleTests: FactoryOutsideAdapter = async (_family, _action, request) => {
		const bundle = request.part;
		if (typeof bundle !== 'string' || bundle !== ctx.bag['ui-part-code'])
			throw coded('MODULE_UNIT_TESTS_FAILED', 'Missing or mismatched generated UI bundle');
		if (!moduleChild) {
			const declared = cfg.spec.steps.find(
				(step) => step.id === 'run-module-unit-tests'
			)?.callFactory;
			const modes =
				declared?.factory === 'ModuleUnitTestFactory' && declared.modes?.length
					? declared.modes
					: (['mock'] as Array<'mock' | 'live'>);
			moduleInputs = { ...ctx.bag, 'ui-part-code': bundle, part: bundle };
			const result = await callFactory({
				factory: 'ModuleUnitTestFactory',
				modes,
				budgetUsd: declared?.factory === 'ModuleUnitTestFactory' ? declared.budgetUsd : 0,
				inputs: moduleInputs
			});
			moduleChild = checkedUiModuleResult(result, moduleInputs, cfg.mock ? ['mock'] : modes);
		}
		if (!moduleChild || !moduleInputs || moduleVerified)
			throw coded('TEST_FACTORY_FAILED', 'Expected fresh ModuleUnitTestFactory result');
		moduleVerified = await ctx.outsideAdapter(
			'module-tests',
			'invoke',
			bindUiModuleChild(request, moduleChild, moduleInputs)
		);
		if (
			(moduleVerified.ok !== true && moduleVerified.passed !== true) ||
			(typeof moduleVerified.codeSha256 === 'string' &&
				moduleVerified.codeSha256 !== moduleChild.codeSha256)
		)
			throw coded('TEST_FACTORY_FAILED', 'ModuleUnitTestFactory returned no pass result');
		return moduleVerified;
	};
	const runPartTester: FactoryOutsideAdapter = async (family, action, request) => {
		// Mock replay answers from scripts; only a testActions opt-in reaches
		// the test adapter, which decides the pass/fail mapping below.
		if (cfg.mock && options.testActions?.has('part-tester:run')) {
			const result = await ctx.outsideAdapter(family, action, request);
			if (result.ok !== true || result.passed !== true)
				throw coded('PART_REVIEW_FAILED', 'UI part tester returned no pass result');
			return result;
		}
		for (const key of 'ui-part-code prepared-targets judge-rows module-test-result planCommit planSha256 planPath'.split(
			' '
		)) {
			if (Object.hasOwn(request, key))
				throw coded(
					'PART_REVIEW_FAILED',
					'UI part tester does not accept caller-supplied runner inputs'
				);
		}
		const declared = cfg.spec.steps.find(
			(step) => step.id === 'run-module-unit-tests'
		)?.callFactory;
		const modes =
			declared?.factory === 'ModuleUnitTestFactory' && declared.modes?.length
				? declared.modes
				: (['mock'] as Array<'mock' | 'live'>);
		const populated = populatedPartFixture(
			ctx.bag.approvedPlan,
			request.part,
			request.target,
			ctx.bag.planSha256,
			ctx.bag['ui-part-code']
		);
		const inputs = {
			planCommit: ctx.bag.planCommit,
			planSha256: ctx.bag.planSha256,
			...(ctx.bag.planPath !== undefined ? { planPath: ctx.bag.planPath } : {}),
			...(ctx.bag.uiTheme !== undefined ? { uiTheme: ctx.bag.uiTheme } : {}),
			...(populated ? { state: populated.state, visualFixture: populated.visualFixture } : {}),
			'prepared-targets': ctx.bag['prepared-targets'],
			'judge-rows': ctx.bag['judge-rows'],
			'ui-part-code': ctx.bag['ui-part-code'],
			'module-test-result': ctx.bag['module-test-result']
		};
		checkedUiModuleResult(
			inputs['module-test-result'] as Record<string, unknown>,
			inputs,
			cfg.mock ? ['mock'] : modes
		);
		const { bindUiPartTester } = await import('./factoryRunUiPartTester');
		const result = await ctx.outsideAdapter(
			'part-tester',
			'run',
			bindUiPartTester(request, inputs)
		);
		if (result.ok !== true || result.passed !== true)
			throw coded('PART_REVIEW_FAILED', 'UI part tester returned no pass result');
		return result;
	};
	const runRegistryUpdate: FactoryOutsideAdapter = async (_family, _action, request) => {
		// Mock replay answers from scripts or the test adapter; only live landing needs bound proof.
		if (cfg.mock) return ctx.outsideAdapter('registry', 'update', request);
		const evidence = uiRegistryEvidence(ctx.bag);
		if (!isDeepStrictEqual(request.parts, evidence.parts))
			throw coded('E_BAD_ACTION_REQUEST', 'registry:update parts do not match the tested parts');
		const verified = await ctx.outsideAdapter(
			'registry',
			'update',
			bindUiRegistryChild(request, evidence, ctx.bag)
		);
		if (
			verified.ok !== true ||
			verified.codeSha256 !== evidence.codeSha256 ||
			verified.planSha256 !== evidence.planSha256 ||
			!isDeepStrictEqual(verified.paths, evidence.paths) ||
			!isDeepStrictEqual(verified.parts, evidence.parts)
		)
			throw coded('E_BAD_ACTION_REQUEST', 'registry:update returned unverified evidence');
		registryLand = verified;
		return verified;
	};
	const runGitPushBranch: FactoryOutsideAdapter = async (family, action, request) => {
		const branch = typeof request.branch === 'string' ? request.branch : '';
		let landedWave = false;
		if (!cfg.mock && branch && hasLocalBranchRef(projectRoot, branch)) {
			if (ctx.bag['test-factory-result'] && waveCommit) {
				await commitUiCompletedReceipt(projectRoot, branch, ctx.bag, waveCommit);
			} else if (ctx.bag['part-review-result'] && ctx.bag['ui-part-code'] && !waveCommit) {
				waveCommit = commitUiWaveParts(projectRoot, branch, ctx.bag).commit;
				landedWave = true;
			}
		}
		const pushed = await ctx.outsideAdapter(family, action, request);
		if (landedWave && branch) waveCommit = localBranchHash(projectRoot, branch) ?? waveCommit;
		return pushed;
	};
	const outsideAdapter: FactoryOutsideAdapter = async (family, action, request) => {
		if (ui && family + ':' + action === 'git:push-branch')
			return runGitPushBranch(family, action, request);
		if (ui && family + ':' + action === 'module-tests:invoke')
			return runModuleTests(family, action, request);
		if (ui && family + ':' + action === 'part-tester:run')
			return runPartTester(family, action, request);
		if (ui && family + ':' + action === 'registry:update')
			return runRegistryUpdate(family, action, request);
		if (ui && family + ':' + action === 'target:prepare') {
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
		}
		if (!ui || family + ':' + action !== 'test-factory:invoke')
			return ctx.outsideAdapter(family, action, request);
		if (cfg.mock && !called) {
			const declared = cfg.spec.steps.find((step) => step.id === 'run-test-factory')?.callFactory;
			if (declared?.factory === 'TestFactory') await callFactory({ ...declared, inputs: ctx.bag });
		}
		if (!child || verified)
			throw coded('E_SUB_FACTORY_FAILED', 'Expected fresh TestFactory receipts');
		// The step request carries only target/modes/budget; the verifier also
		// rechecks the bag-bound source evidence against the proof hashes.
		verified = await ctx.outsideAdapter(
			family,
			action,
			bindUiTestChild(
				{
					...request,
					'ui-part-code': ctx.bag['ui-part-code'],
					'module-test-result': ctx.bag['module-test-result']
				},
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
		registryLand: () => registryLand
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
	// Fill only missing verified fields on landed-parts; a contradictory step
	// output is left untouched so the TestFactory bind still fails closed.
	completeLandedParts(result, step.id, calls.registryLand());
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

import { isDeepStrictEqual } from 'node:util';
import type { FactoryJsonRecord as Row } from './factoryBuild.types';
import type { FactoryOutsideAdapter, FactoryCallFactoryRequest } from './factoryRun.types';
import type { FactoryRunContext, FactoryRunConfig } from './factoryRunRunner.types';
import { runUiModuleTests, runUiTestFactory } from './factoryRunUiModuleTests';
import { runUiPartTester } from './factoryRunUiPartTester';
import {
	bindUiRegistryChild,
	uiRegistryEvidence,
	runBoundUiRegistryUpdate
} from './factoryRunUiRegistryUpdate';

const pending = new WeakMap<Row, string>();
const tested = new WeakMap<FactoryRunContext, Row>();

function fail(code: string, message: string): never {
	throw Object.assign(new Error(message), { code });
}

function bound(action: string, handler: typeof runUiModuleTests) {
	return (root: string, request: Row, outDir?: string) => {
		if (pending.get(request) !== action)
			fail('E_ACTION_NOT_WIRED', 'Missing runner evidence for ' + action);
		pending.delete(request);
		return handler(root, request, outDir);
	};
}

export const UI_HANDLERS = {
	'module-tests:invoke': bound('module-tests:invoke', runUiModuleTests),
	'part-tester:run': bound('part-tester:run', runUiPartTester),
	'test-factory:invoke': bound('test-factory:invoke', runUiTestFactory),
	'registry:update': runBoundUiRegistryUpdate
};

function bindInput(key: string, request: Row, bag: Row) {
	const fields = [
		'ui-part-code',
		'prepared-targets',
		'judge-rows',
		'planCommit',
		'planSha256',
		'planPath',
		'module-test-result',
		'approvedPlan',
		'visualFixture'
	];
	const enriched = { ...request };
	for (const field of fields) {
		if (Object.hasOwn(request, field)) fail('E_BAD_ACTION_REQUEST', 'Runner input override');
		if (Object.hasOwn(bag, field)) enriched[field] = bag[field];
	}
	pending.set(enriched, key);
	return enriched;
}

function checkModule(ctx: FactoryRunContext) {
	const proof = tested.get(ctx);
	if (!proof || !isDeepStrictEqual(proof, ctx.bag['module-test-result']))
		fail('MODULE_UNIT_TESTS_FAILED', 'Expected module evidence from this run');
	return uiRegistryEvidence(ctx.bag);
}

async function updateRegistry(ctx: FactoryRunContext, next: FactoryOutsideAdapter, request: Row) {
	const evidence = checkModule(ctx);
	const result = await next('registry', 'update', bindUiRegistryChild(request, evidence, ctx.bag));
	if (
		result.ok !== true ||
		result.codeSha256 !== evidence.codeSha256 ||
		result.planSha256 !== evidence.planSha256 ||
		!isDeepStrictEqual(result.paths, evidence.paths) ||
		!isDeepStrictEqual(result.parts, evidence.parts)
	)
		fail('E_BAD_ACTION_REQUEST', 'Invalid registry evidence');
	return result;
}

export function applyLanding(outputs: Row, landed?: Row) {
	if (!landed) return;
	const original = outputs['landed-parts'];
	if (!original || typeof original !== 'object')
		fail('INVALID_BUILD_REQUEST', 'Expected landed parts');
	outputs['landed-parts'] = { ...original, ...landed };
}

export function uiStepAdapters(ctx: FactoryRunContext, next: FactoryOutsideAdapter) {
	let landed: Row | undefined;
	let invoked = false;
	const outsideAdapter: FactoryOutsideAdapter = async (family, action, request) => {
		const key = family + ':' + action;
		if (key === 'target:prepare') {
			const { item, buildName, name, planPath, planSha256, planCommit, approvedPlan } = ctx.bag;
			return next(family, action, {
				...request,
				item,
				buildName: buildName ?? name,
				planPath,
				planSha256,
				planCommit,
				approvedPlan
			});
		}
		if (!Object.hasOwn(UI_HANDLERS, key)) return next(family, action, request);
		if (key === 'registry:update') {
			const result = await updateRegistry(ctx, next, request);
			landed = result;
			return result;
		}
		if (key === 'part-tester:run') checkModule(ctx);
		if (
			key === 'test-factory:invoke' &&
			(!tested.has(ctx) || !isDeepStrictEqual(tested.get(ctx), ctx.bag['module-test-result']))
		)
			fail('TEST_FACTORY_FAILED', 'Missing module evidence');
		const input = bindInput(key, request, ctx.bag);
		const result = await next(family, action, input);
		if (key === 'module-tests:invoke') {
			invoked = true;
			tested.set(ctx, globalThis.structuredClone(result));
		}
		return result;
	};
	return { outsideAdapter, landed: () => landed, invoked: () => invoked };
}

export function validateUiCall(cfg: FactoryRunConfig, request: FactoryCallFactoryRequest) {
	if (cfg.spec.name !== 'UIBuildFactory' || request.factory !== 'TestFactory') return;
	const both = isDeepStrictEqual(request.modes, ['mock', 'live']);
	if (request.flow || request.budgetUsd !== 0.5 || (!cfg.mock && !both))
		fail('E_SUB_FACTORY_FAILED', 'Invalid UI TestFactory modes or budget');
}

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { bindUiPartTester, runBoundUiPartTester } from './factoryRunUiPartTester';
import { resolveTransportLockedFiles } from './factoryRunUiPartTrackerRunner';
import { resolveFilterRulesFromPlan } from './factoryRunUiFilterSweep';
import { buildSignedVisualFixture } from './factoryRunUiVisualFixture';
import { uiStateReachSchema } from './factoryRunUiStateReach';
import type {
	UiStateRenderRequest,
	UiStatesBatchRenderRequest
} from './factoryRunUiStateCapture';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { runUiTestFactory } from './factoryRunUiModuleTests';
import type { UiTestFactoryDeps } from './factoryRunUiModuleTests';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

/**
 * Consume this run's runner-bound TestFactory invocation once. A direct host
 * call carries no symbol proof and stays unwired; the verifier rechecks the
 * target, modes, budget, source hashes and both child receipts.
 */
export async function runBoundUiTestFactory(
	root: string,
	request: FactoryJsonRecord,
	outDir?: string,
	deps: UiTestFactoryDeps = {}
) {
	if (!Object.getOwnPropertySymbols(request).length)
		throw coded('E_ACTION_NOT_WIRED', 'test-factory:invoke has no live adapter');
	return runUiTestFactory(root, request, outDir, {
		...(deps.renderState
			? { renderState: deps.renderState }
			: { renderStates: deps.renderStates ?? renderPlannedStates })
	});
}

/** Register the TestFactory invocation handler with optional test-only render dependencies. */
export function boundUiTestFactoryHandler(deps: UiTestFactoryDeps = {}) {
	return (root: string, request: FactoryJsonRecord, outDir?: string) =>
		runBoundUiTestFactory(root, request, outDir, deps);
}

export async function renderPlannedState(req: UiStateRenderRequest) {
	const { part, path: target } = req.target;
	const { state, planSha256, projectId } = req;
	const { entry, props } = resolvePlannedState(req);
	const visualFixture = buildSignedVisualFixture({ part, target, state, planSha256, props, entry });
	const baseInputs = req.inputs ?? {};
	const filterRules = Array.isArray(baseInputs.filterRules)
		? baseInputs.filterRules
		: resolveFilterRulesFromPlan(baseInputs.approvedPlan ?? baseInputs.uiWiring ?? baseInputs.plan);
	const lockedFiles = resolveTransportLockedFiles(baseInputs, {}, req.root);
	const inputs = {
		...baseInputs,
		planSha256,
		state,
		projectId,
		visualFixture,
		...(filterRules !== undefined ? { filterRules } : {}),
		...(lockedFiles ? { lockedFiles } : {})
	};
	return runBoundUiPartTester(req.root, bindUiPartTester({ part, target }, inputs), req.outDir);
}

/** Render all plan states for one target in a single transport and browser session. */
export async function renderPlannedStates(req: UiStatesBatchRenderRequest) {
	const { part, path: target } = req.target;
	const { planSha256, projectId } = req;
	const stateBatch = req.states.map(({ state, visualFixture }) => {
		const { entry, props } = resolvePlannedState({ target: req.target, state, visualFixture });
		return {
			state,
			visualFixture: buildSignedVisualFixture({ part, target, state, planSha256, props, entry })
		};
	});
	const baseInputs = req.inputs ?? {};
	const filterRules = Array.isArray(baseInputs.filterRules)
		? baseInputs.filterRules
		: resolveFilterRulesFromPlan(baseInputs.approvedPlan ?? baseInputs.uiWiring ?? baseInputs.plan);
	const lockedFiles = resolveTransportLockedFiles(baseInputs, {}, req.root);
	const inputs = {
		...baseInputs,
		planSha256,
		projectId,
		stateBatch,
		...(filterRules !== undefined ? { filterRules } : {}),
		...(lockedFiles ? { lockedFiles } : {})
	};
	return runBoundUiPartTester(req.root, bindUiPartTester({ part, target }, inputs), req.outDir);
}

/** Resolve the exact target's props from this named plan state before browser work. */
export function plannedStateProps(
	req: Pick<UiStateRenderRequest, 'target' | 'state' | 'visualFixture'>
): Record<string, unknown> {
	return resolvePlannedState(req).props;
}

function resolvePlannedState(
	req: Pick<UiStateRenderRequest, 'target' | 'state' | 'visualFixture'>
) {
	const { part, path: target } = req.target;
	const { state, visualFixture } = req;
	const entry = z
		.object({
			name: z.literal(state),
			fixtureProps: z.record(z.string(), z.record(z.string(), z.json())),
			reach: uiStateReachSchema.optional()
		})
		.safeParse(visualFixture?.planState);
	const props = entry.success ? entry.data.fixtureProps[target] : undefined;
	if (!props)
		throw coded(
			'TEST_FACTORY_FAILED',
			`No planned fixture for ${target} in state ${state} (${part})`
		);
	return { entry: entry.data, props };
}

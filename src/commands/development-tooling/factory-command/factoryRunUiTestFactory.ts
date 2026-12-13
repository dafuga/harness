import { createHash } from 'node:crypto';
import { z } from 'zod';
import { bindUiPartTester, runBoundUiPartTester } from './factoryRunUiPartTester';
import { computeVisualFixtureSha256 } from './factoryRunUiVisualFixture';
import type { UiStateRenderRequest } from './factoryRunUiStateCapture';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { runUiTestFactory } from './factoryRunUiModuleTests';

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
	outDir?: string
) {
	if (!Object.getOwnPropertySymbols(request).length)
		throw coded('E_ACTION_NOT_WIRED', 'test-factory:invoke has no live adapter');
	return runUiTestFactory(root, request, outDir, { renderState: renderPlannedState });
}

export async function renderPlannedState(req: UiStateRenderRequest) {
	const { part, path: target } = req.target;
	const { state, planSha256, projectId } = req;
	const entry = z
		.object({
			name: z.literal(state),
			fixtureProps: z.record(z.string(), z.record(z.string(), z.json()))
		})
		.parse(req.visualFixture.planState);
	const props = entry.fixtureProps[target];
	if (!props) throw coded('TEST_FACTORY_FAILED', 'Missing fixture for ' + target + ' in ' + state);
	const designBindingSha256 = createHash('sha256').update(JSON.stringify(entry)).digest('hex');
	const bound = { part, target, state, planSha256, props, designBindingSha256 };
	const visualFixture = { ...bound, visualFixtureSha256: computeVisualFixtureSha256(bound) };
	const inputs = { ...req.inputs, planSha256, state, projectId, visualFixture };
	return runBoundUiPartTester(req.root, bindUiPartTester({ part, target }, inputs), req.outDir);
}

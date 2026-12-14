import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunReceipt } from './factoryRun.types';
import { resolveFilterRulesFromPlan } from './factoryRunUiFilterSweep';
import { gateUiScreenshotProofs } from './factoryRunUiScreenshotProof';
import type { UiScreenshotGateTarget } from './factoryRunUiScreenshotProof.types';
import {
	captureAndVerifyUiPlanStates,
	type UiStateRenderCallback,
	type UiStatesBatchRenderCallback
} from './factoryRunUiStateCapture';

export type UiTestChildProof = {
	result: FactoryJsonRecord;
	target: unknown;
	codeSha256: unknown;
	planSha256: unknown;
	targets: UiScreenshotGateTarget[];
	planCommit?: string;
	projectId?: string;
	plan: unknown;
	planStates?: string[];
	visualFixture: unknown;
	visualFixtures: unknown;
	testerInputs: FactoryJsonRecord;
};

const requiredSteps =
	'load-target prepare-env run-target-steps check-handoff-seams run-baseline-compare diagnose-failures render-result-sheet gate-exit'.split(
		' '
	);

export function failUiTest(message: string, code = 'TEST_FACTORY_FAILED'): never {
	throw Object.assign(new Error(message), { code });
}

export function sha256Hex(source: string): string {
	return createHash('sha256').update(source).digest('hex');
}

export function rejectUiTestOverrides(request: FactoryJsonRecord) {
	const forbidden =
		'command commands compareCommand testCommand cwd path testPath targetPath stepCode exportName args script shell contract';
	for (const key of forbidden.split(' ')) {
		if (Object.hasOwn(request, key))
			failUiTest('UI tests do not accept command or path overrides', 'E_BAD_ACTION_REQUEST');
	}
}

export function checkUiTargetLinks(root: string, paths: string[]) {
	for (const path of paths) {
		let current = root;
		for (const segment of path.split('/')) {
			current = join(current, segment);
			if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
				failUiTest('UI targets cannot contain symbolic links', 'MODULE_UNIT_TESTS_FAILED');
		}
	}
}

export function moduleEvidence(inputs: FactoryJsonRecord) {
	const source = inputs['ui-part-code'];
	const tests = inputs['module-test-result'] as FactoryJsonRecord | undefined;
	if (
		typeof source !== 'string' ||
		tests?.passed !== true ||
		tests.ok !== true ||
		tests.codeSha256 !== sha256Hex(source)
	)
		failUiTest('Expected evidence for the generated source');
	return tests;
}

export function uiTarget(inputs: FactoryJsonRecord) {
	const tests = moduleEvidence(inputs);
	const landed = inputs['landed-parts'] as FactoryJsonRecord | undefined;
	if (
		!landed ||
		!Array.isArray(tests.paths) ||
		!tests.paths.length ||
		landed.target !== tests.paths[0] ||
		!isDeepStrictEqual(landed.paths, tests.paths) ||
		!isDeepStrictEqual(landed.parts, tests.parts)
	)
		failUiTest('Landed targets must match the tested module');
	return { target: landed.target, codeSha256: tests.codeSha256, planSha256: tests.planSha256 };
}

export async function writeUiTestArtifact(outDir: string | undefined, request: FactoryJsonRecord) {
	if (!outDir || (request.path !== 'test-receipt.json' && request.path !== 'result-sheet.png'))
		failUiTest('Unexpected artifact');
	checkUiTargetLinks(outDir, ['files/' + request.path]);
	const { hostOutsideAdapter } = await import('./factoryRunAdapters');
	return hostOutsideAdapter(outDir, outDir)('write-test-artifacts', 'write', request);
}

export function proofTargets(inputs: FactoryJsonRecord, fallback: string) {
	const prepared = inputs['prepared-targets'];
	if (Array.isArray(prepared) && prepared.length) {
		return (prepared as FactoryJsonRecord[]).map((row) => ({
			part: String(row.part),
			path: String(row.path ?? row.target ?? fallback)
		}));
	}
	const landed = inputs['landed-parts'] as FactoryJsonRecord | undefined;
	const parts = Array.isArray(landed?.parts) ? (landed.parts as string[]) : [];
	return parts.map((part) => ({ part, path: fallback }));
}

export function testerBag(inputs: FactoryJsonRecord, planSha256: unknown): FactoryJsonRecord {
	const bag: FactoryJsonRecord = { planSha256 };
	for (const key of [
		'prepared-targets',
		'judge-rows',
		'ui-part-code',
		'module-test-result',
		'planCommit',
		'planPath',
		'planSha256',
		'uiTheme',
		'projectId',
		'filterRules',
		'approvedPlan',
		'uiWiring',
		'reusedComponents',
		'lockedFiles'
	]) {
		if (inputs[key] !== undefined) bag[key] = inputs[key];
	}
	if (bag.filterRules === undefined) {
		const resolved = resolveFilterRulesFromPlan(inputs.approvedPlan ?? inputs.uiWiring ?? inputs.plan);
		if (resolved !== undefined) bag.filterRules = resolved;
	}
	return bag;
}

function checkGate(receipt: FactoryRunReceipt, mock: boolean) {
	const passed = receipt.steps
		.filter((step) => step.status === 'passed')
		.map((step) => step.stepId);
	if (
		!isDeepStrictEqual(passed, requiredSteps) ||
		receipt.steps.some((step) => step.status === 'failed') ||
		!Number.isFinite(receipt.costUsd) ||
		receipt.costUsd < 0 ||
		receipt.costUsd > (mock ? 0 : 0.5) ||
		(mock && receipt.paidCalls !== 0)
	)
		failUiTest('TestFactory gate or budget failed');
}

export function checkedReceipt(receipt: FactoryRunReceipt, mode: string, outDir: string) {
	const mock = mode === 'mock';
	const path = join(outDir, 'sub-factories', 'TestFactory', mode, 'run-receipt.json');
	if (
		receipt?.name !== 'TestFactory' ||
		receipt.mode !== mode ||
		receipt.flow !== (mock ? 'mock-test' : 'ai-test') ||
		receipt.status !== 'passed' ||
		receipt.stoppedAt ||
		receipt.receiptPath !== path
	)
		failUiTest('Missing or invalid TestFactory receipt for ' + mode);
	checkGate(receipt, mock);
	return {
		receiptPath: path,
		status: receipt.status,
		mode,
		costUsd: receipt.costUsd,
		paidCalls: receipt.paidCalls
	};
}

function checkSource(request: FactoryJsonRecord, proof: UiTestChildProof) {
	const tests = moduleEvidence(request);
	if (
		proof.result.factory !== 'TestFactory' ||
		proof.result.status !== 'passed' ||
		tests.codeSha256 !== proof.codeSha256 ||
		tests.planSha256 !== proof.planSha256
	)
		failUiTest('UI source changed after testing');
}

export function assertUiTestInvocation(
	request: FactoryJsonRecord,
	proof: UiTestChildProof | undefined,
	outDir: string | undefined,
	modes: string[]
): asserts proof is UiTestChildProof {
	if (!proof || !outDir || !isAbsolute(outDir)) failUiTest('Missing TestFactory invocation');
	const mock = modes.length === 1;
	if (
		request.target !== proof.target ||
		!isDeepStrictEqual(request.modes, modes) ||
		!isDeepStrictEqual(proof.result.modes, modes) ||
		request.budgetUsd !== (mock ? 0 : 0.5)
	)
		failUiTest('Expected the declared TestFactory invocation');
	checkSource(request, proof);
}

export async function resolveUiTestScreenshots(options: {
	root: string;
	outDir: string;
	proof: UiTestChildProof;
	mock: boolean;
	renderState?: UiStateRenderCallback;
	renderStates?: UiStatesBatchRenderCallback;
}) {
	const { root, outDir, proof, mock, renderState, renderStates } = options;
	if (mock) return undefined;
	if (typeof proof.codeSha256 !== 'string' || typeof proof.planSha256 !== 'string')
		failUiTest('Missing source or plan digest for screenshot proof');
	const base = {
		root,
		outDir,
		targets: proof.targets,
		codeSha256: proof.codeSha256,
		planSha256: proof.planSha256,
		planCommit: proof.planCommit,
		projectId: proof.projectId,
		planStates: proof.planStates
	};
	if (renderState || renderStates) {
		return captureAndVerifyUiPlanStates(
			{
				...base,
				plan: proof.plan,
				visualFixture: proof.visualFixture,
				visualFixtures: proof.visualFixtures,
				testerInputs: proof.testerInputs,
				reuseVerifiedPopulated: true
			},
			{ renderState, renderStates }
		);
	}
	return gateUiScreenshotProofs(base);
}

import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryOutsideAdapter, FactoryRunReceipt } from './factoryRun.types';
import { runModuleUnitTestFactory } from './moduleUnitTestFactory';

const childProof = Symbol('TestFactory invocation');
const targetFactory = 'ModuleUnitTestFactory';

function fail(message: string, code = 'TEST_FACTORY_FAILED'): never {
	throw Object.assign(new Error(message), { code });
}

function rejectOverrides(request: FactoryJsonRecord) {
	const forbidden =
		'command commands compareCommand testCommand cwd path testPath targetPath stepCode exportName args script shell contract';
	for (const key of forbidden.split(' ')) {
		if (Object.hasOwn(request, key))
			fail('UI tests do not accept command or path overrides', 'E_BAD_ACTION_REQUEST');
	}
}

function checkLinks(root: string, paths: string[]) {
	for (const path of paths) {
		let current = root;
		for (const segment of path.split('/')) {
			current = join(current, segment);
			if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
				fail('UI targets cannot contain symbolic links', 'MODULE_UNIT_TESTS_FAILED');
		}
	}
}

function moduleEvidence(inputs: FactoryJsonRecord) {
	const source = inputs['ui-part-code'];
	const tests = inputs['module-test-result'] as FactoryJsonRecord | undefined;
	if (
		typeof source !== 'string' ||
		tests?.passed !== true ||
		tests.ok !== true ||
		tests.codeSha256 !== createHash('sha256').update(source).digest('hex')
	)
		fail('Expected evidence for the generated source');
	return tests;
}

function uiTarget(inputs: FactoryJsonRecord) {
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
		fail('Landed targets must match the tested module');
	return { target: landed.target, codeSha256: tests.codeSha256, planSha256: tests.planSha256 };
}

async function writeArtifact(outDir: string | undefined, request: FactoryJsonRecord) {
	if (!outDir || (request.path !== 'test-receipt.json' && request.path !== 'result-sheet.png'))
		fail('Unexpected artifact');
	checkLinks(outDir, ['files/' + request.path]);
	const { hostOutsideAdapter } = await import('./factoryRunAdapters');
	return hostOutsideAdapter(outDir, outDir)('write-test-artifacts', 'write', request);
}

/** Give TestFactory a local module contract, never a path to execute or the parent factory itself. */
export function uiTestChild(inputs: FactoryJsonRecord, liveDir?: string) {
	const target = uiTarget(inputs);
	const contract = { name: targetFactory, schemaVersion: 1, steps: [{ id: 'module-tests' }] };
	let checked = false;
	const outsideAdapter: FactoryOutsideAdapter = async (family, action, request) => {
		const key = family + ':' + action;
		if (key === 'write-test-artifacts:write') return writeArtifact(liveDir, request);
		if (key === 'read-target-files:read' && request.path === target.target)
			return { content: JSON.stringify(contract) };
		if (key !== 'run-target-factory:run' || request.name !== targetFactory || checked)
			fail('Unexpected UI test action');
		const output = await runModuleUnitTestFactory({ factory: targetFactory, inputs }, ['mock']);
		if (
			output.codeSha256 !== target.codeSha256 ||
			output.planSha256 !== target.planSha256 ||
			!isDeepStrictEqual(output.paths, (inputs['landed-parts'] as FactoryJsonRecord).paths)
		)
			fail('TestFactory ran a different module');
		checked = true;
		return {
			ok: true,
			stepResults: [{ stepId: 'module-tests', status: 'passed', output }],
			targetOutputs: output
		};
	};
	return {
		inputs: { targetType: 'module', targetPath: target.target, sampleInput: target },
		outsideAdapter,
		testActions: liveDir
			? undefined
			: new Set(['read-target-files:read', 'run-target-factory:run']),
		checked: () => checked
	};
}

/** The symbol travels through trusted adapter spreads but cannot come from JSON or a previous run. */
export function bindUiTestChild(
	request: FactoryJsonRecord,
	result: FactoryJsonRecord,
	inputs: FactoryJsonRecord
) {
	return { ...request, [childProof]: { result, ...uiTarget(inputs) } };
}

const requiredSteps =
	'load-target prepare-env run-target-steps check-handoff-seams run-baseline-compare diagnose-failures render-result-sheet gate-exit'.split(
		' '
	);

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
		fail('TestFactory gate or budget failed');
}

function checkedReceipt(receipt: FactoryRunReceipt, mode: string, outDir: string) {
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
		fail('Missing or invalid TestFactory receipt for ' + mode);
	checkGate(receipt, mock);
	return {
		receiptPath: path,
		status: receipt.status,
		mode,
		costUsd: receipt.costUsd,
		paidCalls: receipt.paidCalls
	};
}

function checkSource(
	request: FactoryJsonRecord,
	proof: ReturnType<typeof bindUiTestChild>[typeof childProof]
) {
	const tests = moduleEvidence(request);
	if (
		proof.result.factory !== 'TestFactory' ||
		proof.result.status !== 'passed' ||
		tests.codeSha256 !== proof.codeSha256 ||
		tests.planSha256 !== proof.planSha256
	)
		fail('UI source changed after testing');
}

/** Consume this step's already-run children once. Never rerun a model or read a stale receipt. */
export async function runUiTestFactory(
	_root: string,
	request: FactoryJsonRecord,
	outDir?: string
): Promise<FactoryJsonRecord> {
	rejectOverrides(request);
	const proof = (request as ReturnType<typeof bindUiTestChild>)[childProof];
	const mock = isDeepStrictEqual(request.modes, ['mock']);
	const modes = mock ? ['mock'] : ['mock', 'live'];
	if (!proof || !outDir || !isAbsolute(outDir)) fail('Missing TestFactory invocation');
	if (
		request.target !== proof.target ||
		!isDeepStrictEqual(request.modes, modes) ||
		!isDeepStrictEqual(proof.result.modes, modes) ||
		request.budgetUsd !== (mock ? 0 : 0.5)
	)
		fail('Expected the declared TestFactory invocation');
	checkSource(request, proof);
	const receipts = proof.result.receipts as Record<string, FactoryRunReceipt>;
	const entries = modes.map((mode) => [mode, checkedReceipt(receipts[mode], mode, outDir)]);
	return {
		ok: true,
		passed: true,
		codeSha256: proof.codeSha256,
		receipts: Object.fromEntries(entries)
	};
}

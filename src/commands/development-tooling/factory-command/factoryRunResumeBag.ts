// @harness-uid u_kw7hf3onif
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunReceipt } from './factoryRun.types';
import { buildPreparedTargetsFromCode, buildWaveWork } from './factoryRunResumeTargets';

function nonEmptyString(value: unknown): string | undefined {
	return typeof value === 'string' && value ? value : undefined;
}

function extractPlanMetadata(
	initialPlan: Record<string, unknown>,
	validateReq?: Record<string, unknown>,
	expectedInputs?: Record<string, unknown>
) {
	const rawPlan = expectedInputs?.approvedPlan;
	const approvedPlanObj =
		rawPlan && typeof rawPlan === 'object' && !Array.isArray(rawPlan)
			? (rawPlan as Record<string, unknown>)
			: undefined;
	const targetKind = nonEmptyString(initialPlan.target) ?? nonEmptyString(expectedInputs?.target) ?? 'page';
	return {
		buildName: nonEmptyString(initialPlan.name) ?? nonEmptyString(approvedPlanObj?.name),
		targetKind,
		planKind: nonEmptyString(approvedPlanObj?.kind) ?? targetKind,
		planMode: nonEmptyString(initialPlan.mode) ?? nonEmptyString(expectedInputs?.mode) ?? 'create',
		planCommit: nonEmptyString(validateReq?.branch) ?? nonEmptyString(initialPlan.from) ?? nonEmptyString(expectedInputs?.planCommit),
		planSha256: nonEmptyString(expectedInputs?.planSha256)
	};
}

function buildLandedPartsEntry(
	branch: unknown,
	landedTarget: string,
	landedPartsOrdered: string[],
	rebuilt: ReturnType<typeof buildPreparedTargetsFromCode>
) {
	const paths = rebuilt?.moduleTestResult.paths;
	return {
		branch,
		remote: 'origin',
		target: landedTarget,
		parts: landedPartsOrdered,
		...(paths ? { paths } : {}),
		...(rebuilt ? { codeSha256: rebuilt.moduleTestResult.codeSha256, planSha256: rebuilt.moduleTestResult.planSha256 } : {}),
		updated: landedPartsOrdered.length
	};
}

function attachRebuiltOutputs(
	bag: FactoryJsonRecord,
	rebuilt: ReturnType<typeof buildPreparedTargetsFromCode>,
	needsFreshModuleTests: boolean,
	stoppedAt: string,
	receipt: Partial<FactoryRunReceipt>
): void {
	if (rebuilt) {
		bag['prepared-targets'] = rebuilt.prepared;
		bag['judge-rows'] = rebuilt.judgeRows;
		if (!needsFreshModuleTests) bag['module-test-result'] = rebuilt.moduleTestResult;
	}
	if (stoppedAt === 'finish-build') bag['test-factory-result'] = { ok: true, passed: true, status: 'passed' };
	if (receipt.reusedComponents?.length) bag.reusedComponents = receipt.reusedComponents;
}

export function buildReconstructedBag(params: {
	initialPlan: Record<string, unknown>;
	validateReq?: Record<string, unknown>;
	expectedInputs?: Record<string, unknown>;
	receipt: Partial<FactoryRunReceipt>;
	lastCode: string;
	landedPartNames: readonly string[];
	stoppedAt: string;
}): { bag: FactoryJsonRecord; planCommit?: string; needsFreshModuleTests: boolean } {
	const { initialPlan, validateReq, expectedInputs, receipt, lastCode, landedPartNames, stoppedAt } = params;
	const meta = extractPlanMetadata(initialPlan, validateReq, expectedInputs);
	const rebuilt = buildPreparedTargetsFromCode(lastCode, meta.planSha256 ?? '0'.repeat(64), landedPartNames, expectedInputs?.approvedPlan);
	const landedPartsOrdered = rebuilt?.moduleTestResult.parts ?? [...landedPartNames];
	const landedTarget = rebuilt?.moduleTestResult.paths?.[0] ?? nonEmptyString(initialPlan.target) ?? 'page';
	const needsFreshModuleTests = stoppedAt === 'test-part-and-eye-review' || stoppedAt === 'land-wave';
	const { dependencyWaves, waveWork } = buildWaveWork(landedPartsOrdered);
	const branch = initialPlan.branch ?? `build/${String(initialPlan.item)}`;
	const nameFields = meta.buildName ? { name: meta.buildName, buildName: meta.buildName } : {};
	const bag: FactoryJsonRecord = {
		...nameFields,
		item: initialPlan.item,
		trackerItem: initialPlan.item,
		target: meta.targetKind,
		kind: meta.planKind,
		mode: meta.planMode,
		'ui-part-code': lastCode,
		'initial-receipt': initialPlan,
		'tracker-item': { id: initialPlan.item, item: initialPlan.item },
		'settled-plan': {
			...initialPlan,
			...(meta.buildName ? { name: meta.buildName } : {}),
			parts: landedPartsOrdered,
			remainingParts: landedPartsOrdered,
			remainingPartNames: landedPartsOrdered,
			plannedParts: landedPartsOrdered,
			plannedPartNames: landedPartsOrdered
		},
		'dependency-waves': dependencyWaves,
		'wave-work': waveWork,
		'validated-request': { item: initialPlan.item, ...nameFields, branch, target: meta.targetKind, mock: false },
		'landed-parts': buildLandedPartsEntry(branch, landedTarget, landedPartsOrdered, rebuilt)
	};
	if (meta.planCommit) { bag.planCommit = meta.planCommit; bag.from = meta.planCommit; }
	if (typeof params.expectedInputs?.planPath === 'string' && params.expectedInputs.planPath) {
		bag.planPath = params.expectedInputs.planPath;
	}
	if (params.expectedInputs?.approvedPlan !== undefined) bag.approvedPlan = params.expectedInputs.approvedPlan;
	if (params.expectedInputs?.uiWiring !== undefined) bag.uiWiring = params.expectedInputs.uiWiring;
	if (params.expectedInputs?.reusedComponents !== undefined) bag.reusedComponents = params.expectedInputs.reusedComponents;
	if (meta.planSha256) bag.planSha256 = meta.planSha256;
	attachRebuiltOutputs(bag, rebuilt, needsFreshModuleTests, stoppedAt, receipt);
	return { bag, planCommit: meta.planCommit, needsFreshModuleTests };
}

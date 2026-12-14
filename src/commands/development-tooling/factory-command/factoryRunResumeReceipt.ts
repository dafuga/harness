// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryJsonRecord } from './factoryBuild.types';
import type { FactoryRunActionReceipt, FactoryRunReceipt, FactoryRunStepReceipt } from './factoryRun.types';
import type { FactoryLimitResumeState } from './factoryRunResume.types';
import {
	buildPreparedTargetsFromCode,
	buildWaveWork,
	extractHashes,
	readSummaryCliCommit
} from './factoryRunResumeTargets';

export const POST_LAND_RESUME_STEPS = new Set(['run-test-factory', 'finish-build']);

function nonEmptyString(value: unknown): string | undefined {
	return typeof value === 'string' && value ? value : undefined;
}

function collectVerifiedPriorSteps(
	name: string,
	steps: readonly FactoryRunStepReceipt[],
	priorStepIds: readonly string[],
	explicitTarget: string | undefined
): Map<string, FactoryRunStepReceipt> | undefined {
	const latestByStep = new Map<string, FactoryRunStepReceipt>();
	const lastPassedByStep = new Map<string, FactoryRunStepReceipt>();
	for (const s of steps) {
		latestByStep.set(s.stepId, s);
		if (s.status === 'passed') lastPassedByStep.set(s.stepId, s);
	}
	for (const id of priorStepIds) {
		const st = id === 'run-test-factory' ? latestByStep.get(id) : lastPassedByStep.get(id);
		if (!st || st.status !== 'passed') {
			if (explicitTarget) {
				throw new ExpectedCliError(
					`Cannot resume ${name} from ${explicitTarget}: prior step ${id} has not passed (cannot skip forward).`
				);
			}
			return undefined;
		}
	}
	return lastPassedByStep;
}

function extractCodeHistory(actions: readonly FactoryRunActionReceipt[]) {
	let pendingCode: string | undefined;
	let pendingRound = 0;
	let lastLanded: { code: string; parts: string[]; round: number } | undefined;
	for (const a of actions) {
		if (a.action === 'module-tests:invoke' && typeof a.request?.part === 'string') {
			pendingCode = a.request.part;
			pendingRound += 1;
		} else if (
			a.stepId === 'land-wave' &&
			a.action === 'registry:update' &&
			Array.isArray(a.request?.parts) &&
			a.request.parts.length > 0 &&
			pendingCode
		) {
			lastLanded = { code: pendingCode, parts: a.request.parts.map(String), round: pendingRound };
		}
	}
	return { pendingCode, pendingRound, lastLanded };
}

function buildReconstructedBag(params: {
	initialPlan: Record<string, unknown>;
	validateReq?: Record<string, unknown>;
	expectedInputs?: Record<string, unknown>;
	receipt: Partial<FactoryRunReceipt>;
	lastCode: string;
	landedPartNames: readonly string[];
	stoppedAt: string;
}): { bag: FactoryJsonRecord; planCommit?: string; needsFreshModuleTests: boolean } {
	const { initialPlan, validateReq, expectedInputs, receipt, lastCode, landedPartNames, stoppedAt } = params;
	const approvedPlanObj =
		expectedInputs?.approvedPlan && typeof expectedInputs.approvedPlan === 'object' && !Array.isArray(expectedInputs.approvedPlan)
			? (expectedInputs.approvedPlan as Record<string, unknown>)
			: undefined;
	const buildName = nonEmptyString(initialPlan.name) ?? nonEmptyString(approvedPlanObj?.name);
	const targetKind = nonEmptyString(initialPlan.target) ?? nonEmptyString(expectedInputs?.target) ?? 'page';
	const planKind = nonEmptyString(approvedPlanObj?.kind) ?? targetKind;
	const planMode = nonEmptyString(initialPlan.mode) ?? nonEmptyString(expectedInputs?.mode) ?? 'create';
	const planCommit = nonEmptyString(validateReq?.branch) ?? nonEmptyString(initialPlan.from);
	const planSha256 = nonEmptyString(expectedInputs?.planSha256);
	const rebuilt = buildPreparedTargetsFromCode(lastCode, planSha256 ?? '0'.repeat(64), landedPartNames, expectedInputs?.approvedPlan);
	const landedPaths = rebuilt?.moduleTestResult.paths;
	const landedPartsOrdered = rebuilt?.moduleTestResult.parts ?? [...landedPartNames];
	const landedTarget = landedPaths?.[0] ?? nonEmptyString(initialPlan.target) ?? 'page';
	const needsFreshModuleTests = stoppedAt === 'test-part-and-eye-review' || stoppedAt === 'land-wave';
	const { dependencyWaves, waveWork } = buildWaveWork(landedPartsOrdered);
	const settledPlan = {
		...initialPlan,
		...(buildName ? { name: buildName } : {}),
		parts: landedPartsOrdered,
		remainingParts: landedPartsOrdered,
		remainingPartNames: landedPartsOrdered,
		plannedParts: landedPartsOrdered,
		plannedPartNames: landedPartsOrdered
	};
	const bag: FactoryJsonRecord = {
		...(buildName ? { name: buildName, buildName } : {}),
		item: initialPlan.item,
		trackerItem: initialPlan.item,
		target: targetKind,
		kind: planKind,
		mode: planMode,
		...(planCommit ? { planCommit, from: planCommit } : {}),
		...(planSha256 ? { planSha256 } : {}),
		'ui-part-code': lastCode,
		'initial-receipt': initialPlan,
		'tracker-item': { id: initialPlan.item, item: initialPlan.item },
		'settled-plan': settledPlan,
		'dependency-waves': dependencyWaves,
		'wave-work': waveWork,
		'validated-request': {
			item: initialPlan.item,
			...(buildName ? { name: buildName, buildName } : {}),
			branch: initialPlan.branch ?? `build/${String(initialPlan.item)}`,
			target: targetKind,
			mock: false
		},
		'landed-parts': {
			branch: initialPlan.branch ?? `build/${String(initialPlan.item)}`,
			remote: 'origin',
			target: landedTarget,
			parts: landedPartsOrdered,
			...(landedPaths ? { paths: landedPaths } : {}),
			...(rebuilt ? { codeSha256: rebuilt.moduleTestResult.codeSha256, planSha256: rebuilt.moduleTestResult.planSha256 } : {}),
			updated: landedPartsOrdered.length
		},
		...(rebuilt
			? {
					'prepared-targets': rebuilt.prepared,
					'judge-rows': rebuilt.judgeRows,
					...(needsFreshModuleTests ? {} : { 'module-test-result': rebuilt.moduleTestResult })
				}
			: {}),
		...(stoppedAt === 'finish-build' ? { 'test-factory-result': { ok: true, passed: true, status: 'passed' } } : {}),
		...(receipt.reusedComponents?.length ? { reusedComponents: receipt.reusedComponents } : {})
	};
	return { bag, planCommit, needsFreshModuleTests };
}

export function reconstructPostLandFromReceipt(
	outDir: string,
	name: string,
	flow: string,
	flowSteps: readonly string[],
	expectedInputs?: Record<string, unknown>,
	resumeFrom?: string
): FactoryLimitResumeState | undefined {
	if (name !== 'UIBuildFactory') return undefined;
	const receiptFile = join(outDir, 'run-receipt.json');
	if (!existsSync(receiptFile)) return undefined;
	let receipt: Partial<FactoryRunReceipt>;
	try {
		receipt = JSON.parse(readFileSync(receiptFile, 'utf8'));
	} catch {
		return undefined;
	}
	const explicitTarget = resumeFrom && flowSteps.includes(resumeFrom) ? resumeFrom : undefined;
	const stoppedAt = explicitTarget ?? receipt.stoppedAt;
	if (receipt.name !== name || receipt.flow !== flow || !stoppedAt || (!explicitTarget && !POST_LAND_RESUME_STEPS.has(stoppedAt))) {
		return undefined;
	}
	const stopIdx = flowSteps.indexOf(stoppedAt);
	if (stopIdx <= 0) return undefined;
	const priorStepIds = flowSteps.slice(0, stopIdx);
	const lastPassedByStep = collectVerifiedPriorSteps(name, Array.isArray(receipt.steps) ? receipt.steps : [], priorStepIds, explicitTarget);
	if (!lastPassedByStep) return undefined;

	const actions = Array.isArray(receipt.actions) ? receipt.actions : [];
	const validateReq = actions.find((a) => a.stepId === 'validate-build-request')?.request as Record<string, unknown> | undefined;
	const prepReq = actions.find((a) => a.stepId === 'prepare-targets-and-judge')?.request as Record<string, unknown> | undefined;
	const initialPlan = (prepReq?.plan ?? {}) as Record<string, unknown>;
	const { pendingCode, pendingRound, lastLanded } = extractCodeHistory(actions);
	const chosen =
		explicitTarget === 'test-part-and-eye-review' && pendingCode
			? { code: pendingCode, parts: lastLanded?.parts ?? [], round: pendingRound }
			: lastLanded ?? (explicitTarget && pendingCode ? { code: pendingCode, parts: [], round: pendingRound } : undefined);
	if (!initialPlan.item || !chosen) return undefined;

	const { bag, planCommit, needsFreshModuleTests } = buildReconstructedBag({
		initialPlan,
		validateReq,
		expectedInputs,
		receipt,
		lastCode: chosen.code,
		landedPartNames: chosen.parts,
		stoppedAt
	});
	const oldCommit = readSummaryCliCommit(outDir) ?? planCommit;
	const hashes = extractHashes(bag);
	return {
		version: 1,
		name,
		flow,
		stoppedAt,
		errorCode: 'POST_LAND_RESUME',
		...(needsFreshModuleTests ? { needsFreshModuleTests: true } : {}),
		resumeReason: `resumed from ${stoppedAt} via verified run-receipt.json using last stored source (round ${chosen.round}, codeSha256=${hashes.codeSha256?.slice(0, 12) ?? 'none'}; no old screenshots reused)`,
		...(oldCommit ? { oldCommit } : {}),
		hashes,
		receipts: priorStepIds.map((id) => lastPassedByStep.get(id)!),
		bag
	};
}

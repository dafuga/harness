// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryRecordedAction, FactoryRunReceipt, FactoryRunStepReceipt } from './factoryRun.types';
import { readReceiptWithCorrection } from './factoryRunReceiptRead';
import type { FactoryLimitResumeState } from './factoryRunResume.types';
import { buildReconstructedBag } from './factoryRunResumeBag';
import { extractHashes, readSummaryCliCommit, sha256 } from './factoryRunResumeTargets';

export const POST_LAND_RESUME_STEPS = new Set(['run-test-factory', 'finish-build']);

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

function extractCodeHistory(actions: readonly FactoryRecordedAction[]) {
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

function readReceiptForResume(outDir: string): Partial<FactoryRunReceipt> | undefined {
	const receiptFile = join(outDir, 'run-receipt.json');
	if (!existsSync(receiptFile)) return undefined;
	try {
		return readReceiptWithCorrection(receiptFile);
	} catch {
		return undefined;
	}
}

function pickChosenCode(
	actions: readonly FactoryRecordedAction[],
	explicitTarget: string | undefined
): { code: string; parts: string[]; round: number } | undefined {
	const { pendingCode, pendingRound, lastLanded } = extractCodeHistory(actions);
	if (explicitTarget === 'test-part-and-eye-review' && pendingCode) {
		return { code: pendingCode, parts: lastLanded?.parts ?? [], round: pendingRound };
	}
	if (lastLanded) return lastLanded;
	return explicitTarget && pendingCode ? { code: pendingCode, parts: [], round: pendingRound } : undefined;
}

function resolveStopTarget(
	receipt: Partial<FactoryRunReceipt> | undefined,
	name: string,
	flow: string,
	flowSteps: readonly string[],
	resumeFrom?: string
): { stoppedAt: string; explicitTarget?: string; priorStepIds: string[] } | undefined {
	if (!receipt || receipt.name !== name || receipt.flow !== flow) return undefined;
	const explicitTarget = resumeFrom && flowSteps.includes(resumeFrom) ? resumeFrom : undefined;
	const stoppedAt = explicitTarget ?? receipt.stoppedAt;
	if (!stoppedAt) return undefined;
	if (!explicitTarget && !POST_LAND_RESUME_STEPS.has(stoppedAt)) return undefined;
	const stopIdx = flowSteps.indexOf(stoppedAt);
	if (stopIdx <= 0) return undefined;
	return { stoppedAt, explicitTarget, priorStepIds: flowSteps.slice(0, stopIdx) };
}

function findAncestorPlanMeta(outDir: string): {
	validateReq?: Record<string, unknown>;
	prepReq?: Record<string, unknown>;
	branch?: string;
} {
	let validateReq: Record<string, unknown> | undefined;
	let prepReq: Record<string, unknown> | undefined;
	let branch: string | undefined;
	let cur = outDir;
	for (let depth = 0; depth < 8 && basename(cur).startsWith('resume-'); depth++) {
		const parent = dirname(cur);
		if (parent === cur) break;
		cur = parent;
		const parsed = readReceiptForResume(cur);
		if (!parsed) break;
		const actions = Array.isArray(parsed.actions) ? parsed.actions : [];
		validateReq ??= actions.find((a) => a.stepId === 'validate-build-request')?.request as Record<string, unknown> | undefined;
		prepReq ??= actions.find((a) => a.stepId === 'prepare-targets-and-judge')?.request as Record<string, unknown> | undefined;
		branch ??= actions.find((a) => a.action === 'git:push-branch' && typeof a.request?.branch === 'string')?.request?.branch as string | undefined;
		if (validateReq && prepReq) break;
	}
	return { validateReq, prepReq, branch };
}

function readProofCodeSha256(outDir: string): string | undefined {
	const idxPath = join(outDir, 'proof-artifacts', 'index.json');
	if (!existsSync(idxPath)) return undefined;
	try {
		const idx = JSON.parse(readFileSync(idxPath, 'utf8')) as { entries?: Array<{ codeSha256?: unknown }> };
		const sha = idx.entries?.[0]?.codeSha256;
		return typeof sha === 'string' && /^[a-f0-9]{64}$/.test(sha) ? sha : undefined;
	} catch {
		return undefined;
	}
}

function extractReceiptPlanContext(
	outDir: string,
	name: string,
	receipt: Partial<FactoryRunReceipt>,
	expectedInputs?: Record<string, unknown>,
	explicitTarget?: string
) {
	const actions = Array.isArray(receipt.actions) ? receipt.actions : [];
	const ancestor =
		!actions.some((a) => a.stepId === 'validate-build-request') || !actions.some((a) => a.stepId === 'prepare-targets-and-judge')
			? findAncestorPlanMeta(outDir)
			: undefined;
	const validateReq = (actions.find((a) => a.stepId === 'validate-build-request')?.request as Record<string, unknown> | undefined) ?? ancestor?.validateReq;
	const prepReq = (actions.find((a) => a.stepId === 'prepare-targets-and-judge')?.request as Record<string, unknown> | undefined) ?? ancestor?.prepReq;
	const pushBranch = (actions.find((a) => a.action === 'git:push-branch' && typeof a.request?.branch === 'string')?.request?.branch as string | undefined) ?? ancestor?.branch;
	const initialPlan = { ...((prepReq?.plan ?? {}) as Record<string, unknown>) };
	if (!initialPlan.item) {
		const fallbackItem = (typeof expectedInputs?.item === 'string' && expectedInputs.item.trim() ? expectedInputs.item.trim() : undefined) ?? (pushBranch?.startsWith('build/') ? pushBranch.slice('build/'.length) : undefined);
		if (fallbackItem) initialPlan.item = fallbackItem;
	}
	if (!initialPlan.branch && pushBranch) initialPlan.branch = pushBranch;
	const chosen = pickChosenCode(actions, explicitTarget);
	if (!initialPlan.item || !chosen) return undefined;
	const proofCodeSha = readProofCodeSha256(outDir);
	if (proofCodeSha && sha256(chosen.code) !== proofCodeSha) {
		throw new ExpectedCliError(
			`Cannot resume ${name}: latest run code hash (${sha256(chosen.code).slice(0, 12)}) does not match receipt proof (${proofCodeSha.slice(0, 12)}).`
		);
	}
	return { validateReq, initialPlan, chosen };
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
	const receipt = readReceiptForResume(outDir);
	const target = resolveStopTarget(receipt, name, flow, flowSteps, resumeFrom);
	if (!receipt || !target) return undefined;
	const steps = Array.isArray(receipt.steps) ? receipt.steps : [];
	const lastPassedByStep = collectVerifiedPriorSteps(name, steps, target.priorStepIds, target.explicitTarget);
	const planCtx = lastPassedByStep ? extractReceiptPlanContext(outDir, name, receipt, expectedInputs, target.explicitTarget) : undefined;
	if (!lastPassedByStep || !planCtx) return undefined;

	const { bag, planCommit, needsFreshModuleTests } = buildReconstructedBag({
		initialPlan: planCtx.initialPlan,
		validateReq: planCtx.validateReq,
		expectedInputs,
		receipt,
		lastCode: planCtx.chosen.code,
		landedPartNames: planCtx.chosen.parts,
		stoppedAt: target.stoppedAt
	});
	const oldCommit = readSummaryCliCommit(outDir) ?? planCommit;
	const hashes = extractHashes(bag);
	return {
		version: 1, name, flow, stoppedAt: target.stoppedAt, errorCode: 'POST_LAND_RESUME',
		...(needsFreshModuleTests ? { needsFreshModuleTests: true } : {}),
		resumeReason: `resumed from ${target.stoppedAt} via verified run-receipt.json using last stored source (round ${planCtx.chosen.round}, codeSha256=${hashes.codeSha256?.slice(0, 12) ?? 'none'}; no old screenshots reused)`,
		...(oldCommit ? { oldCommit } : {}),
		hashes,
		receipts: target.priorStepIds.map((id) => lastPassedByStep.get(id)!),
		bag
	};
}
